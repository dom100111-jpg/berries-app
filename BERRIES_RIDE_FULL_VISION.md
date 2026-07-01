Berries Ride Full Vision and Expected System Behavior

The Ride side of Berries must work like a real commercial ride-hailing system, not a test app. The goal is to make the client side, driver side, dashboard, request flow, live trip screen, and navigation engine work together smoothly in real time.

From the client side, when a customer requests a ride, the app must open with an Uber-style request experience. The customer should choose pickup and destination, see the route preview, see estimated time, distance, price, and available ride options. The design must be clean, modern, compact, and professional, similar to Uber’s request flow.

After the client sends the request, the request must appear live on the driver side without refreshing the app. The driver must see the pickup, destination, distance, estimated time, price, and client information clearly. The driver can accept or reject the request. Once accepted, the request must be locked to that driver, and the client must immediately see that a driver has accepted.

The driver side must behave like a professional navigation app. The map should use a Google Maps-style navigation design with smooth camera follow, proper zoom, heading rotation, pitch, route lines, maneuver banner, ETA, distance, and live car movement. The driver’s car must not disappear after accepting a request. The route must not be hardcoded. It must update based on the driver’s real live location.

The navigation engine must handle live location, route snapping, heading, speed, camera movement, route progress, rerouting, distance to pickup, distance to destination, ETA, and arrival detection. If the driver leaves the selected route, the engine must detect it and reroute immediately using the real road network. The engine should know possible routes before the driver reaches the destination, so the app can react fast without delay.

The ride engine must connect all ride states properly: requested, accepted, driver arriving, arrived, picked up, in progress, completed, and cancelled. Each button must only work when it is supposed to work. After pressing a button, it must update the database, update the client side, update the driver side, and disable or change correctly. No button should remain active incorrectly.

The live trip screen must be connected to the request system, the driver dashboard, Supabase real-time, live location table, messages table, provider profile, vehicle profile, and ride request table. The app must not require manual refresh. All important changes must update live.

The customer side must show the driver moving in real time, the route to pickup, the driver ETA, and later the route to dropoff. The client must see clear trip status updates such as driver accepted, driver is arriving, driver arrived, trip started, and trip completed.

The driver dashboard must show online status, current assigned trip, available nearby requests, profile, vehicle, wallet, history, and request actions. Going online must make the driver available. Going offline must remove the driver from active matching.

The admin side must support provider verification, providers list, customer issues, disputes, requests to admin, live monitor, wallet, payout, reports, and ride settings. Verified drivers must move from verification to providers. Pending drivers must stay in verification.

The visual style must stay consistent:
Client request file: Uber-style.
Driver trip/navigation file: Google Maps-style navigation.
Dashboard/admin pages: compact Berries blue-and-white commercial style.
Icons: MaterialCommunityIcons only.
No emojis.
Small text.
Compact cards.
Clean spacing.
Professional production layout.

The system must use real data only. No fake route, no testing placeholders, no hardcoded car movement, no forced dummy coordinates. Everything must come from real location, real Supabase data, real request state, and real engine logic.

The main purpose is to make Berries Ride feel alive: when the customer requests, the driver receives it live; when the driver accepts, the customer sees it live; when the driver moves, the map moves live; when the route changes, the navigation engine updates live; when buttons are pressed, both sides update immediately.

This is the dream for the Berries Ride side: a real, smooth, commercial ride-hailing system with Uber-style requesting, Google-style navigation, strong real-time behavior, proper route engine, proper driver flow, proper customer tracking, and clean professional design.

this is what i designe the buttons to do :