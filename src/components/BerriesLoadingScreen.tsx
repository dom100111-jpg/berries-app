// src/components/BerriesLoadingScreen.tsx

import { MaterialCommunityIcons } from "@expo/vector-icons";
import React, { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, Text, useWindowDimensions, View } from "react-native";

type Props = {
  text?: string;
};

export default function BerriesLoadingScreen({ text = "Loading..." }: Props) {
  const { width, height } = useWindowDimensions();

  const open = useRef(new Animated.Value(0)).current;
  const drop = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.parallel([
          Animated.timing(open, {
            toValue: 1,
            duration: 800,
            easing: Easing.out(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(drop, {
            toValue: 1,
            duration: 1100,
            easing: Easing.in(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(pulse, {
            toValue: 1,
            duration: 800,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ]),
        Animated.parallel([
          Animated.timing(open, {
            toValue: 0,
            duration: 700,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(pulse, {
            toValue: 0,
            duration: 700,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ]),
        Animated.timing(drop, {
          toValue: 0,
          duration: 1,
          useNativeDriver: true,
        }),
      ])
    ).start();
  }, [drop, open, pulse]);

  const leftMove = open.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -34],
  });

  const rightMove = open.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 34],
  });

  const dropY = drop.interpolate({
    inputRange: [0, 1],
    outputRange: [0, height * 0.55],
  });

  const dropOpacity = drop.interpolate({
    inputRange: [0, 0.12, 0.85, 1],
    outputRange: [0, 0.75, 0.75, 0],
  });

  const pulseScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.08],
  });

  return (
    <View style={[styles.screen, { width, height }]}>
      <View style={styles.logoWrap}>
        <Animated.View style={[styles.logoLayer, { transform: [{ translateX: leftMove }, { scale: pulseScale }] }]}>
          <MaterialCommunityIcons name="fruit-cherries" size={210} color="#ef4444" />
        </Animated.View>

        <Animated.View style={[styles.logoLayer, { transform: [{ translateX: rightMove }, { scale: pulseScale }] }]}>
          <MaterialCommunityIcons name="fruit-cherries" size={210} color="#dc2626" />
        </Animated.View>

        {[0, 1, 2, 3, 4, 5, 6].map((item) => (
          <Animated.View
            key={item}
            style={[
              styles.drop,
              {
                left: width / 2 - 34 + item * 11,
                opacity: dropOpacity,
                transform: [{ translateY: dropY }],
              },
            ]}
          />
        ))}
      </View>

      <Text style={styles.text}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    backgroundColor: "#000000",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "stretch",
  },
  logoWrap: {
    width: "100%",
    height: 250,
    alignItems: "center",
    justifyContent: "center",
  },
  logoLayer: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
  },
  drop: {
    position: "absolute",
    top: 150,
    width: 6,
    height: 22,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.55)",
  },
  text: {
    marginTop: 18,
    fontSize: 13,
    fontWeight: "900",
    color: "#ffffff",
  },
});