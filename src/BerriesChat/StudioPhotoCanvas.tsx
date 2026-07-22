import {
  Blur,
  Canvas,
  Circle,
  ColorMatrix,
  Fill,
  Group,
  Image as SkiaImage,
  Line,
  Paragraph,
  Path,
  RadialGradient,
  Rect,
  RoundedRect,
  Skia,
  TextAlign,
  useImage,
  vec,
} from "@shopify/react-native-skia";
import type { CanvasRef } from "@shopify/react-native-skia";
import React, { useMemo, useRef } from "react";
import {
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import type {
  StudioPhotoImageLayer,
  StudioPhotoLayer,
  StudioPhotoSettings,
  StudioPhotoShapeLayer,
  StudioPhotoStickerLayer,
  StudioPhotoTextLayer,
} from "./StudioTypes";
import { buildPhotoColorMatrix } from "./StudioPhotoUtils";

export type PhotoCanvasSize = { width: number; height: number };

type Props = {
  sourceUri: string;
  photo: StudioPhotoSettings;
  size: PhotoCanvasSize;
  canvasRef: React.RefObject<CanvasRef | null>;
  selectedLayerId: string;
  interactive?: boolean;
  onSelectLayer?: (layerId: string) => void;
  onChangeLayer?: (
    layerId: string,
    patch: Partial<StudioPhotoLayer>,
    complete?: boolean
  ) => void;
};

function radians(degrees: number) {
  return (degrees * Math.PI) / 180;
}

function layerRect(layer: StudioPhotoLayer, size: PhotoCanvasSize) {
  const width = Math.max(1, layer.width * size.width);
  const height = Math.max(1, layer.height * size.height);
  return {
    x: layer.x * size.width - width / 2,
    y: layer.y * size.height - height / 2,
    width,
    height,
    cx: layer.x * size.width,
    cy: layer.y * size.height,
  };
}

function makeMaskPath(
  layer: StudioPhotoImageLayer,
  size: PhotoCanvasSize
) {
  const frame = layerRect(layer, size);
  if (layer.mask === "none") return null;
  const path = Skia.Path.Make();

  if (layer.mask === "diamond") {
    path.moveTo(frame.cx, frame.y);
    path.lineTo(frame.x + frame.width, frame.cy);
    path.lineTo(frame.cx, frame.y + frame.height);
    path.lineTo(frame.x, frame.cy);
    path.close();
    return path;
  }

  const radius =
    layer.mask === "circle"
      ? Math.min(frame.width, frame.height) / 2
      : layer.mask === "squircle"
        ? Math.min(frame.width, frame.height) * 0.28
        : Math.min(frame.width, frame.height) * layer.cornerRadius;

  path.addRRect(
    Skia.RRectXY(
      Skia.XYWHRect(frame.x, frame.y, frame.width, frame.height),
      radius,
      radius
    )
  );
  return path;
}

function ImageLayer({
  layer,
  sourceUri,
  size,
  defaultFilter,
  defaultAdjustments,
}: {
  layer: StudioPhotoImageLayer;
  sourceUri: string;
  size: PhotoCanvasSize;
  defaultFilter: StudioPhotoSettings["filter"];
  defaultAdjustments: StudioPhotoSettings["adjustments"];
}) {
  const uri = layer.sourceUrl || sourceUri;
  const image = useImage(uri);
  const frame = layerRect(layer, size);
  const adjustments = useMemo(
    () => ({ ...defaultAdjustments, ...(layer.adjustments || {}) }),
    [defaultAdjustments, layer.adjustments]
  );
  const colorMatrix = useMemo(
    () => buildPhotoColorMatrix(layer.filter || defaultFilter, adjustments),
    [adjustments, defaultFilter, layer.filter]
  );
  const blur = adjustments.blur;
  const sharpness = adjustments.sharpness;
  const clip = useMemo(() => makeMaskPath(layer, size), [layer, size.width, size.height]);
  if (!image || !layer.visible) return null;

  const imageNode = (
    <SkiaImage
      image={image}
      x={frame.x}
      y={frame.y}
      width={frame.width}
      height={frame.height}
      fit={layer.fit}
    >
      {blur > 0.01 ? (
        <Blur blur={blur * 0.16} mode="clamp">
          <ColorMatrix matrix={colorMatrix} />
        </Blur>
      ) : (
        <ColorMatrix matrix={colorMatrix} />
      )}
    </SkiaImage>
  );

  return (
    <Group
      opacity={layer.opacity}
      origin={vec(frame.cx, frame.cy)}
      transform={[
        { rotate: radians(layer.rotation) },
        { scaleX: layer.flipX ? -1 : 1 },
        { scaleY: layer.flipY ? -1 : 1 },
      ]}
    >
      {clip ? <Group clip={clip}>{imageNode}</Group> : imageNode}
      {sharpness > 0 ? (
        <Group
          opacity={Math.min(0.34, sharpness / 260)}
          blendMode="overlay"
          clip={clip || undefined}
        >
          <SkiaImage
            image={image}
            x={frame.x}
            y={frame.y}
            width={frame.width}
            height={frame.height}
            fit={layer.fit}
          />
        </Group>
      ) : null}
      {Number(layer.adjustments?.vignette || 0) > 0 ? (
        <Group clip={clip || undefined}>
          <Rect
            x={frame.x}
            y={frame.y}
            width={frame.width}
            height={frame.height}
            opacity={Math.min(
              0.72,
              Number(layer.adjustments?.vignette || 0) / 110
            )}
          >
            <RadialGradient
              c={vec(frame.cx, frame.cy)}
              r={Math.max(frame.width, frame.height) * 0.68}
              colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.9)"]}
              positions={[0.35, 1]}
            />
          </Rect>
        </Group>
      ) : null}
      {layer.borderWidth > 0 ? (
        <RoundedRect
          x={frame.x}
          y={frame.y}
          width={frame.width}
          height={frame.height}
          r={
            layer.mask === "circle"
              ? Math.min(frame.width, frame.height) / 2
              : Math.min(frame.width, frame.height) * layer.cornerRadius
          }
          color={layer.borderColor}
          style="stroke"
          strokeWidth={layer.borderWidth}
        />
      ) : null}
    </Group>
  );
}

function TextLayer({
  layer,
  size,
}: {
  layer: StudioPhotoTextLayer;
  size: PhotoCanvasSize;
}) {
  const frame = layerRect(layer, size);
  const fontFamily =
    layer.fontFamily === "serif"
      ? Platform.select({ ios: "Georgia", default: "serif" })
      : layer.fontFamily === "mono"
        ? Platform.select({ ios: "Menlo", default: "monospace" })
        : Platform.select({ ios: "Helvetica", default: "sans-serif" });

  const paragraph = useMemo(() => {
    const align =
      layer.align === "left"
        ? TextAlign.Left
        : layer.align === "right"
          ? TextAlign.Right
          : TextAlign.Center;
    const builder = Skia.ParagraphBuilder.Make({ textAlign: align });
    builder
      .pushStyle({
        color: Skia.Color(layer.color),
        fontFamilies: [fontFamily || "sans-serif"],
        fontSize: Math.max(10, layer.fontSize * (size.width / 1080)),
        fontStyle: {
          weight: layer.fontWeight === "bold" ? 700 : 400,
          slant: layer.fontStyle === "italic" ? 1 : 0,
        },
        letterSpacing: layer.letterSpacing,
        heightMultiplier: layer.lineHeight,
        shadows: [
          {
            color: Skia.Color("rgba(0,0,0,0.28)"),
            offset: vec(0, 1.5),
            blurRadius: 2,
          },
        ],
      })
      .addText(layer.text || "Text")
      .pop();
    const value = builder.build();
    value.layout(frame.width);
    return value;
  }, [
    frame.width,
    fontFamily,
    layer.align,
    layer.color,
    layer.fontSize,
    layer.fontStyle,
    layer.fontWeight,
    layer.letterSpacing,
    layer.lineHeight,
    layer.text,
    size.width,
  ]);

  if (!layer.visible) return null;
  return (
    <Group
      opacity={layer.opacity}
      origin={vec(frame.cx, frame.cy)}
      transform={[{ rotate: radians(layer.rotation) }]}
    >
      {layer.backgroundOpacity > 0 ? (
        <RoundedRect
          x={frame.x}
          y={frame.y}
          width={frame.width}
          height={frame.height}
          r={Math.min(frame.width, frame.height) * 0.08}
          color={withAlpha(layer.backgroundColor, layer.backgroundOpacity)}
        />
      ) : null}
      <Paragraph
        paragraph={paragraph}
        x={frame.x + 6}
        y={frame.y + Math.max(4, (frame.height - paragraph.getHeight()) / 2)}
        width={Math.max(1, frame.width - 12)}
      />
    </Group>
  );
}

function StickerLayer({
  layer,
  size,
}: {
  layer: StudioPhotoStickerLayer;
  size: PhotoCanvasSize;
}) {
  const frame = layerRect(layer, size);
  const paragraph = useMemo(() => {
    const builder = Skia.ParagraphBuilder.Make({ textAlign: TextAlign.Center });
    builder
      .pushStyle({
        color: Skia.Color("#ffffff"),
        fontSize: Math.max(14, frame.height * 0.8),
        fontFamilies: [
          Platform.select({
            ios: "Apple Color Emoji",
            default: "Noto Color Emoji",
          }) || "sans-serif",
        ],
      })
      .addText(layer.emoji)
      .pop();
    const result = builder.build();
    result.layout(frame.width);
    return result;
  }, [frame.height, frame.width, layer.emoji]);

  if (!layer.visible) return null;
  return (
    <Group
      opacity={layer.opacity}
      origin={vec(frame.cx, frame.cy)}
      transform={[{ rotate: radians(layer.rotation) }]}
    >
      {layer.backgroundColor !== "transparent" ? (
        <Circle
          cx={frame.cx}
          cy={frame.cy}
          r={Math.min(frame.width, frame.height) / 2}
          color={layer.backgroundColor}
        />
      ) : null}
      <Paragraph
        paragraph={paragraph}
        x={frame.x}
        y={frame.y + Math.max(0, (frame.height - paragraph.getHeight()) / 2)}
        width={frame.width}
      />
    </Group>
  );
}

function shapePath(layer: StudioPhotoShapeLayer, size: PhotoCanvasSize) {
  const frame = layerRect(layer, size);
  const path = Skia.Path.Make();
  if (layer.shape === "triangle") {
    path.moveTo(frame.cx, frame.y);
    path.lineTo(frame.x + frame.width, frame.y + frame.height);
    path.lineTo(frame.x, frame.y + frame.height);
    path.close();
  } else if (layer.shape === "star") {
    const outer = Math.min(frame.width, frame.height) / 2;
    const inner = outer * 0.45;
    for (let index = 0; index < 10; index += 1) {
      const radius = index % 2 === 0 ? outer : inner;
      const angle = -Math.PI / 2 + (index * Math.PI) / 5;
      const x = frame.cx + Math.cos(angle) * radius;
      const y = frame.cy + Math.sin(angle) * radius;
      if (index === 0) path.moveTo(x, y);
      else path.lineTo(x, y);
    }
    path.close();
  } else if (layer.shape === "heart") {
    const x = frame.x;
    const y = frame.y;
    const w = frame.width;
    const h = frame.height;
    path.moveTo(x + w / 2, y + h);
    path.cubicTo(x + w * 0.08, y + h * 0.72, x, y + h * 0.36, x + w * 0.25, y + h * 0.18);
    path.cubicTo(x + w * 0.42, y, x + w * 0.5, y + h * 0.16, x + w * 0.5, y + h * 0.26);
    path.cubicTo(x + w * 0.5, y + h * 0.16, x + w * 0.58, y, x + w * 0.75, y + h * 0.18);
    path.cubicTo(x + w, y + h * 0.36, x + w * 0.92, y + h * 0.72, x + w / 2, y + h);
    path.close();
  }
  return path;
}

function ShapeLayer({
  layer,
  size,
}: {
  layer: StudioPhotoShapeLayer;
  size: PhotoCanvasSize;
}) {
  const frame = layerRect(layer, size);
  if (!layer.visible) return null;
  const path = shapePath(layer, size);

  return (
    <Group
      opacity={layer.opacity}
      origin={vec(frame.cx, frame.cy)}
      transform={[{ rotate: radians(layer.rotation) }]}
    >
      {layer.shape === "circle" ? (
        <>
          <Circle
            cx={frame.cx}
            cy={frame.cy}
            r={Math.min(frame.width, frame.height) / 2}
            color={layer.fillColor}
          />
          {layer.strokeWidth > 0 ? (
            <Circle
              cx={frame.cx}
              cy={frame.cy}
              r={Math.max(1, Math.min(frame.width, frame.height) / 2 - layer.strokeWidth / 2)}
              color={layer.strokeColor}
              style="stroke"
              strokeWidth={layer.strokeWidth}
            />
          ) : null}
        </>
      ) : layer.shape === "line" ? (
        <Line
          p1={vec(frame.x, frame.cy)}
          p2={vec(frame.x + frame.width, frame.cy)}
          color={layer.strokeColor}
          strokeWidth={Math.max(1, layer.strokeWidth)}
          strokeCap="round"
        />
      ) : layer.shape === "rectangle" ? (
        <>
          <RoundedRect
            x={frame.x}
            y={frame.y}
            width={frame.width}
            height={frame.height}
            r={Math.min(frame.width, frame.height) * layer.cornerRadius}
            color={layer.fillColor}
          />
          {layer.strokeWidth > 0 ? (
            <RoundedRect
              x={frame.x}
              y={frame.y}
              width={frame.width}
              height={frame.height}
              r={Math.min(frame.width, frame.height) * layer.cornerRadius}
              color={layer.strokeColor}
              style="stroke"
              strokeWidth={layer.strokeWidth}
            />
          ) : null}
        </>
      ) : (
        <>
          <Path path={path} color={layer.fillColor} />
          {layer.strokeWidth > 0 ? (
            <Path
              path={path}
              color={layer.strokeColor}
              style="stroke"
              strokeWidth={layer.strokeWidth}
              strokeJoin="round"
            />
          ) : null}
        </>
      )}
    </Group>
  );
}

function GlobalFrame({
  photo,
  size,
}: {
  photo: StudioPhotoSettings;
  size: PhotoCanvasSize;
}) {
  const frame = photo.frame;
  if (frame.style === "none" || frame.width <= 0) return null;
  const width = Math.min(frame.width, Math.min(size.width, size.height) * 0.12);

  if (frame.style === "polaroid") {
    return (
      <>
        <Rect x={0} y={0} width={size.width} height={width} color={frame.color} />
        <Rect x={0} y={0} width={width} height={size.height} color={frame.color} />
        <Rect x={size.width - width} y={0} width={width} height={size.height} color={frame.color} />
        <Rect x={0} y={size.height - width * 2.5} width={size.width} height={width * 2.5} color={frame.color} />
      </>
    );
  }

  if (frame.style === "film") {
    return (
      <>
        <Rect x={0} y={0} width={size.width} height={width * 1.35} color="#111111" />
        <Rect x={0} y={size.height - width * 1.35} width={size.width} height={width * 1.35} color="#111111" />
        {Array.from({ length: 10 }).map((_, index) => (
          <React.Fragment key={index}>
            <Rect
              x={(index + 0.22) * (size.width / 10)}
              y={width * 0.25}
              width={size.width / 18}
              height={width * 0.72}
              color="#f8fafc"
            />
            <Rect
              x={(index + 0.22) * (size.width / 10)}
              y={size.height - width * 1.05}
              width={size.width / 18}
              height={width * 0.72}
              color="#f8fafc"
            />
          </React.Fragment>
        ))}
      </>
    );
  }

  return (
    <RoundedRect
      x={width / 2}
      y={width / 2}
      width={size.width - width}
      height={size.height - width}
      r={frame.style === "neon" ? width : width * 0.25}
      color={frame.color}
      style="stroke"
      strokeWidth={width}
    />
  );
}

function withAlpha(color: string, opacity: number) {
  if (color.startsWith("rgba")) return color;
  if (color.startsWith("#") && color.length === 7) {
    const r = parseInt(color.slice(1, 3), 16);
    const g = parseInt(color.slice(3, 5), 16);
    const b = parseInt(color.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${opacity})`;
  }
  return color;
}

export default function StudioPhotoCanvas({
  sourceUri,
  photo,
  size,
  canvasRef,
  selectedLayerId,
  interactive = true,
  onSelectLayer,
  onChangeLayer,
}: Props) {
  const backgroundSource =
    photo.layers.find(
      (layer): layer is StudioPhotoImageLayer =>
        layer.kind === "image" && layer.id === "base-photo"
    )?.sourceUrl || sourceUri;
  const sourceImage = useImage(backgroundSource);
  const layers = useMemo(
    () => [...photo.layers].filter((layer) => layer.visible).sort((a, b) => a.zIndex - b.zIndex),
    [photo.layers]
  );

  return (
    <View style={[styles.root, { width: size.width, height: size.height }]}>
      <Canvas
        ref={canvasRef}
        style={{ width: size.width, height: size.height }}
      >
        <Fill color={photo.background.color} />
        {photo.background.type === "blurred-photo" && sourceImage ? (
          <SkiaImage
            image={sourceImage}
            x={0}
            y={0}
            width={size.width}
            height={size.height}
            fit="cover"
            opacity={0.75}
          >
            <Blur blur={Math.max(4, photo.background.blur)} mode="clamp" />
          </SkiaImage>
        ) : null}

        {layers.map((layer) => {
          if (layer.kind === "image") {
            return (
              <ImageLayer
                key={layer.id}
                layer={layer}
                sourceUri={sourceUri}
                size={size}
                defaultFilter={photo.filter}
                defaultAdjustments={photo.adjustments}
              />
            );
          }
          if (layer.kind === "text") {
            return <TextLayer key={layer.id} layer={layer} size={size} />;
          }
          if (layer.kind === "sticker") {
            return <StickerLayer key={layer.id} layer={layer} size={size} />;
          }
          return <ShapeLayer key={layer.id} layer={layer} size={size} />;
        })}

        {photo.adjustments.vignette > 0 ? (
          <Rect
            x={0}
            y={0}
            width={size.width}
            height={size.height}
            opacity={Math.min(0.75, photo.adjustments.vignette / 110)}
          >
            <RadialGradient
              c={vec(size.width / 2, size.height / 2)}
              r={Math.max(size.width, size.height) * 0.72}
              colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.92)"]}
              positions={[0.35, 1]}
            />
          </Rect>
        ) : null}
        <GlobalFrame photo={photo} size={size} />
      </Canvas>

      {interactive && onSelectLayer && onChangeLayer ? (
        <LayerInteractionOverlay
          layers={layers}
          size={size}
          selectedLayerId={selectedLayerId}
          onSelect={onSelectLayer}
          onChange={onChangeLayer}
        />
      ) : null}
    </View>
  );
}

function LayerInteractionOverlay({
  layers,
  size,
  selectedLayerId,
  onSelect,
  onChange,
}: {
  layers: StudioPhotoLayer[];
  size: PhotoCanvasSize;
  selectedLayerId: string;
  onSelect: (layerId: string) => void;
  onChange: (
    layerId: string,
    patch: Partial<StudioPhotoLayer>,
    complete?: boolean
  ) => void;
}) {
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {layers.map((layer) => (
        <LayerHitbox
          key={layer.id}
          layer={layer}
          size={size}
          selected={selectedLayerId === layer.id}
          onSelect={() => onSelect(layer.id)}
          onChange={(patch, complete) =>
            onChange(layer.id, patch, complete)
          }
        />
      ))}
    </View>
  );
}

function LayerHitbox({
  layer,
  size,
  selected,
  onSelect,
  onChange,
}: {
  layer: StudioPhotoLayer;
  size: PhotoCanvasSize;
  selected: boolean;
  onSelect: () => void;
  onChange: (
    patch: Partial<StudioPhotoLayer>,
    complete?: boolean
  ) => void;
}) {
  const currentRef = useRef(layer);
  currentRef.current = layer;
  const startRef = useRef(layer);

  const moveResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => selected && !layer.locked,
        onMoveShouldSetPanResponder: () => selected && !layer.locked,
        onPanResponderGrant: () => {
          startRef.current = currentRef.current;
          onSelect();
        },
        onPanResponderMove: (_, gesture) => {
          onChange({
            x: Math.max(
              0,
              Math.min(1, startRef.current.x + gesture.dx / Math.max(1, size.width))
            ),
            y: Math.max(
              0,
              Math.min(1, startRef.current.y + gesture.dy / Math.max(1, size.height))
            ),
          } as Partial<StudioPhotoLayer>, false);
        },
        onPanResponderRelease: () => onChange({}, true),
        onPanResponderTerminate: () => onChange({}, true),
      }),
    [layer.locked, onChange, onSelect, selected, size.height, size.width]
  );

  const resizeResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => selected && !layer.locked,
        onMoveShouldSetPanResponder: () => selected && !layer.locked,
        onPanResponderGrant: () => {
          startRef.current = currentRef.current;
          onSelect();
        },
        onPanResponderMove: (_, gesture) => {
          onChange({
            width: Math.max(
              0.04,
              Math.min(1.5, startRef.current.width + gesture.dx / Math.max(1, size.width))
            ),
            height: Math.max(
              0.04,
              Math.min(1.5, startRef.current.height + gesture.dy / Math.max(1, size.height))
            ),
          } as Partial<StudioPhotoLayer>, false);
        },
        onPanResponderRelease: () => onChange({}, true),
        onPanResponderTerminate: () => onChange({}, true),
      }),
    [layer.locked, onChange, onSelect, selected, size.height, size.width]
  );

  const frame = layerRect(layer, size);
  return (
    <Pressable
      onPress={onSelect}
      {...(selected ? moveResponder.panHandlers : {})}
      style={[
        styles.hitbox,
        {
          left: frame.x,
          top: frame.y,
          width: frame.width,
          height: frame.height,
          transform: [{ rotate: `${layer.rotation}deg` }],
          zIndex: 1000 + layer.zIndex,
        },
        selected && styles.hitboxSelected,
      ]}
    >
      {selected && !layer.locked ? (
        <View
          {...resizeResponder.panHandlers}
          style={styles.resizeHandle}
        />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    position: "relative",
    overflow: "hidden",
    backgroundColor: "#000000",
  },
  hitbox: {
    position: "absolute",
    borderWidth: 0,
  },
  hitboxSelected: {
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: "#22d3ee",
  },
  resizeHandle: {
    position: "absolute",
    right: -10,
    bottom: -10,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: "#0f172a",
    backgroundColor: "#ffffff",
  },
});
