// supabase/functions/stripe-webhook/index.ts

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@14.25.0?target=deno";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

serve(async (req: Request) => {
  const stripeSecret = Deno.env.get("STRIPE_SECRET_KEY");
  const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!stripeSecret || !webhookSecret || !supabaseUrl || !serviceRoleKey) {
    return new Response("Missing server environment variables", { status: 500 });
  }

  const stripe = new Stripe(stripeSecret, { apiVersion: "2023-10-16" });
  const supabase = createClient(supabaseUrl, serviceRoleKey);

  const body = await req.text();
  const sig = req.headers.get("stripe-signature");

  if (!sig) {
    return new Response("Missing stripe signature", { status: 400 });
  }

  let event: Stripe.Event;

  try {
    event = await stripe.webhooks.constructEventAsync(body, sig, webhookSecret);
  } catch (err: any) {
    return new Response(`Webhook Error: ${err?.message || "Invalid signature"}`, {
      status: 400,
    });
  }

  if (event.type !== "checkout.session.completed") {
    return new Response(JSON.stringify({ received: true }), {
      headers: { "Content-Type": "application/json" },
    });
  }

  const session = event.data.object as Stripe.Checkout.Session;
  const now = new Date().toISOString();

  let paymentId = session.metadata?.payment_id || null;

  if (!paymentId && session.id) {
    const { data: foundPayment } = await supabase
      .from("payments")
      .select("id")
      .eq("stripe_session_id", session.id)
      .maybeSingle();

    paymentId = foundPayment?.id || null;
  }

  if (!paymentId) {
    return new Response(JSON.stringify({ received: true, warning: "Missing payment id" }), {
      headers: { "Content-Type": "application/json" },
    });
  }

  const { data: payment, error: paymentError } = await supabase
    .from("payments")
    .select("*")
    .eq("id", paymentId)
    .maybeSingle();

  if (paymentError || !payment) {
    return new Response(JSON.stringify({ received: true, warning: "Payment not found" }), {
      headers: { "Content-Type": "application/json" },
    });
  }

  const oldStatus = payment.payment_status || null;

  if (oldStatus === "paid") {
    return new Response(JSON.stringify({ received: true, already_paid: true }), {
      headers: { "Content-Type": "application/json" },
    });
  }

  const amount = Number(payment.amount || 0);
  const currency = String(payment.currency || "USD").toUpperCase();

  await supabase
    .from("payments")
    .update({
      payment_status: "paid",
      payment_method: "card",
      stripe_session_id: session.id,
      stripe_payment_intent_id:
        typeof session.payment_intent === "string" ? session.payment_intent : null,
      paid_at: now,
      updated_at: now,
    })
    .eq("id", paymentId);

  await supabase.from("payment_events").insert({
    payment_id: paymentId,
    event_type: "stripe_checkout_completed",
    old_status: oldStatus,
    new_status: "paid",
    created_at: now,
  });

  await supabase.from("payment_transactions").insert({
    payment_id: paymentId,
    company_id: payment.company_id || payment.payer_company_id || payment.receiver_company_id || null,
    payer_account_id: payment.payer_account_id || null,
    receiver_account_id: payment.receiver_payment_account_id || null,
    amount,
    currency,
    transaction_type: "card_payment",
    transaction_status: "succeeded",
    provider: "stripe",
    provider_transaction_id:
      typeof session.payment_intent === "string" ? session.payment_intent : session.id,
    created_at: now,
  });

  if (payment.reference_table === "inbound_orders" && payment.reference_id) {
    const { data: order } = await supabase
      .from("inbound_orders")
      .select("*")
      .eq("id", payment.reference_id)
      .maybeSingle();

    if (order) {
      await supabase
        .from("inbound_orders")
        .update({
          status: "paid",
          payment_status: "paid",
          payment_method: "card",
          paid_at: now,
          updated_at: now,
        })
        .eq("id", order.id);

      if (order.supplier_profile_id && order.supplier_user_id && amount > 0) {
        let { data: sellerWallet } = await supabase
          .from("seller_wallets")
          .select("*")
          .eq("seller_profile_id", order.supplier_profile_id)
          .maybeSingle();

        if (!sellerWallet) {
          const { data: createdWallet, error: createWalletError } = await supabase
            .from("seller_wallets")
            .insert({
              seller_profile_id: order.supplier_profile_id,
              seller_user_id: order.supplier_user_id,
              currency,
              balance: 0,
              available_balance: 0,
              pending_balance: 0,
              total_received: 0,
              total_withdrawn: 0,
              created_at: now,
              updated_at: now,
            })
            .select("*")
            .single();

          if (createWalletError) throw createWalletError;
          sellerWallet = createdWallet;
        }

        const { data: existingSellerTx } = await supabase
          .from("seller_wallet_transactions")
          .select("id")
          .eq("source_order_id", order.id)
          .eq("transaction_type", "supplier_card_payment_received")
          .maybeSingle();

        if (!existingSellerTx?.id) {
          await supabase
            .from("seller_wallets")
            .update({
              balance: Number(sellerWallet.balance || 0) + amount,
              available_balance: Number(sellerWallet.available_balance || 0) + amount,
              total_received: Number(sellerWallet.total_received || 0) + amount,
              currency,
              updated_at: now,
            })
            .eq("id", sellerWallet.id);

          await supabase.from("seller_wallet_transactions").insert({
            seller_wallet_id: sellerWallet.id,
            seller_profile_id: order.supplier_profile_id,
            seller_user_id: order.supplier_user_id,
            transaction_type: "supplier_card_payment_received",
            amount,
            currency,
            status: "completed",
            source_type: "company_inbound_order",
            source_order_id: order.id,
            buyer_company_id: order.company_id,
            buyer_user_id: order.created_by || null,
            note: "Card payment received",
            created_at: now,
          });
        }
      }
    }
  }

if (payment.reference_table === "marketplace_orders" && payment.reference_id) {
  const { data: order } = await supabase
    .from("marketplace_orders")
    .select("*")
    .eq("id", payment.reference_id)
    .maybeSingle();

  if (order) {
    await supabase
      .from("marketplace_orders")
      .update({
        payment_status: "paid",
        order_status: "paid",
        updated_at: now,
      })
      .eq("id", order.id);

    const sellerProfileId = order.seller_id;

    const { data: sellerProfile } = await supabase
      .from("seller_profiles")
      .select("id, user_id")
      .eq("id", sellerProfileId)
      .maybeSingle();

    if (sellerProfile?.id && sellerProfile?.user_id && amount > 0) {
      let { data: sellerWallet } = await supabase
        .from("seller_wallets")
        .select("*")
        .eq("seller_profile_id", sellerProfile.id)
        .maybeSingle();

      if (!sellerWallet) {
        const { data: createdWallet, error: createWalletError } = await supabase
          .from("seller_wallets")
          .insert({
            seller_profile_id: sellerProfile.id,
            seller_user_id: sellerProfile.user_id,
            currency,
            balance: 0,
            available_balance: 0,
            pending_balance: 0,
            total_received: 0,
            total_withdrawn: 0,
            created_at: now,
            updated_at: now,
          })
          .select("*")
          .single();

        if (createWalletError) throw createWalletError;
        sellerWallet = createdWallet;
      }

      const { data: existingSellerTx } = await supabase
        .from("seller_wallet_transactions")
        .select("id")
        .eq("source_order_id", order.id)
        .eq("transaction_type", "marketplace_card_payment_received")
        .maybeSingle();

      if (!existingSellerTx?.id) {
        await supabase
          .from("seller_wallets")
          .update({
            balance: Number(sellerWallet.balance || 0) + amount,
            available_balance: Number(sellerWallet.available_balance || 0) + amount,
            total_received: Number(sellerWallet.total_received || 0) + amount,
            currency,
            updated_at: now,
          })
          .eq("id", sellerWallet.id);

        await supabase.from("seller_wallet_transactions").insert({
          seller_wallet_id: sellerWallet.id,
          seller_profile_id: sellerProfile.id,
          seller_user_id: sellerProfile.user_id,
          transaction_type: "marketplace_card_payment_received",
          amount,
          currency,
          status: "completed",
          source_type: "individual_marketplace_order",
          source_order_id: order.id,
          buyer_user_id: order.buyer_user_id || order.user_id || null,
          note: "Individual marketplace card payment received",
          created_at: now,
        });
      }
    }
  }
}

  if (payment.reference_table === "work_orders" && payment.reference_id) {
    await supabase
      .from("work_orders")
      .update({
        payment_status: "paid",
        updated_at: now,
      })
      .eq("id", payment.reference_id);
  }

  if (payment.reference_table === "public_orders" && payment.reference_id) {
    await supabase
      .from("public_orders")
      .update({
        payment_status: "paid",
        order_status: "paid",
        payment_method: "card",
        updated_at: now,
      })
      .eq("id", payment.reference_id);
  }

  const receiverCompanyId = payment.receiver_company_id;

  if (receiverCompanyId && amount > 0) {
    const { data: existingTx } = await supabase
      .from("company_wallet_transactions")
      .select("id")
      .eq("payment_id", paymentId)
      .eq("transaction_type", "sale_income")
      .maybeSingle();

    if (!existingTx?.id) {
      const { data: existingWallet } = await supabase
        .from("company_wallets")
        .select("*")
        .eq("company_id", receiverCompanyId)
        .maybeSingle();

      let walletId = existingWallet?.id || null;

      if (walletId) {
        await supabase
          .from("company_wallets")
          .update({
            balance: Number(existingWallet.balance || 0) + amount,
            available_balance: Number(existingWallet.available_balance || 0) + amount,
            total_received: Number(existingWallet.total_received || 0) + amount,
            currency,
            updated_at: now,
          })
          .eq("id", walletId);
      } else {
        const { data: newWallet, error: walletCreateError } = await supabase
          .from("company_wallets")
          .insert({
            company_id: receiverCompanyId,
            currency,
            balance: amount,
            available_balance: amount,
            pending_balance: 0,
            total_received: amount,
            total_withdrawn: 0,
            created_at: now,
            updated_at: now,
          })
          .select("id")
          .single();

        if (walletCreateError) throw walletCreateError;
        walletId = newWallet.id;
      }

      await supabase.from("company_wallet_transactions").insert({
        wallet_id: walletId,
        company_id: receiverCompanyId,
        payment_id: paymentId,
        order_id:
          payment.reference_table === "work_orders" ||
          payment.reference_table === "public_orders" ||
          payment.reference_table === "inbound_orders"
            ? payment.reference_id
            : null,
        transaction_type: "sale_income",
        amount,
        currency,
        status: "completed",
        note: "Payment received",
        created_at: now,
      });
    }
  }

  return new Response(JSON.stringify({ received: true }), {
    headers: { "Content-Type": "application/json" },
  });
});