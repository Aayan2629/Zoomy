import { type CSSProperties, useEffect, useRef, useState } from "react";
import { Rnd } from "react-rnd";
import { useScopedT } from "@/contexts/I18nContext";
import { getArrowAngle, isCustomArrow } from "@/lib/exporter/arrowGeometry";
import {
	getAnimationPreviewStyle,
	getGlassPreviewStyle,
	getPopupAnimation,
	isRichCard,
	resolveGlass,
	STILL,
} from "@/lib/exporter/glassCard";
import {
	APPLE_FONT_STACK,
	getAppleCardMetrics,
	getLabelCardMetrics,
	getRichCardMetrics,
	LABEL_FONT_STACK,
	shadeHex,
	splitLabelCard,
	splitTitle,
} from "@/lib/exporter/richCard";
import { getSquircleCssRadius } from "@/lib/geometry/squircle";
import { cn } from "@/lib/utils";
import { CustomArrow, getArrowComponent } from "./ArrowSvgs";
import {
	type AnnotationRegion,
	BASE_PREVIEW_WIDTH,
	BLUR_ANNOTATION_STRENGTH,
	type FigureData,
} from "./types";

type Rect = {
	x: number;
	y: number;
	width: number;
	height: number;
};

type SceneTransform = {
	scale: number;
	x: number;
	y: number;
};

interface AnnotationOverlayProps {
	annotation: AnnotationRegion;
	isSelected: boolean;
	containerWidth: number;
	containerHeight: number;
	recordingRect: Rect;
	sceneTransform: SceneTransform;
	interactionScale?: number;
	onPositionChange: (id: string, position: { x: number; y: number }) => void;
	onSizeChange: (id: string, size: { width: number; height: number }) => void;
	onClick: (id: string) => void;
	onContentChange?: (id: string, content: string) => void;
	onDelete?: (id: string) => void;
	onTextEditStart?: () => void;
	zIndex: number;
	isSelectedBoost: boolean; // Boost z-index when selected for easy editing
	/** Zoomy: playhead time, so in/out animations match the export frame by frame. */
	timeMs?: number;
	/** Zoomy: other pop-ups' boxes (screen px) to snap to while dragging. */
	snapTargets?: Rect[];
	/** Zoomy: commits a new arrow angle from the on-canvas rotate handle. */
	onFigureDataChange?: (id: string, figureData: FigureData) => void;
	/** Zoomy: commits a pop-up's new tilt from the on-canvas rotate handle. */
	onStyleChange?: (id: string, style: Partial<AnnotationRegion["style"]>) => void;
}

/** Zoomy snap guides: how close (screen px) before a pop-up snaps to a line. */
const SNAP_THRESHOLD_PX = 6;

type SnapResult = { x: number; y: number; guidesX: number[]; guidesY: number[] };

/**
 * Find the nearest alignment for a box being dragged: frame edges/centre and
 * the edges/centres of other pop-ups. Returns the snapped position and the
 * guide lines to draw (screen px, relative to the overlay).
 */
export function computeSnap(box: Rect, frame: Rect, others: Rect[]): SnapResult {
	const xs = [frame.x, frame.x + frame.width / 2, frame.x + frame.width];
	const ys = [frame.y, frame.y + frame.height / 2, frame.y + frame.height];
	for (const o of others) {
		xs.push(o.x, o.x + o.width / 2, o.x + o.width);
		ys.push(o.y, o.y + o.height / 2, o.y + o.height);
	}
	const best = (edges: number[], lines: number[]) => {
		let shift = 0;
		let guide: number | null = null;
		let distance = SNAP_THRESHOLD_PX + 1;
		for (const edge of edges)
			for (const line of lines) {
				const d = Math.abs(line - edge);
				if (d < distance) {
					distance = d;
					shift = line - edge;
					guide = line;
				}
			}
		return guide === null ? { shift: 0, guides: [] } : { shift, guides: [guide] };
	};
	const bx = best([box.x, box.x + box.width / 2, box.x + box.width], xs);
	const by = best([box.y, box.y + box.height / 2, box.y + box.height], ys);
	return { x: box.x + bx.shift, y: box.y + by.shift, guidesX: bx.guides, guidesY: by.guides };
}

function positivePercent(value: number) {
	if (!Number.isFinite(value)) {
		return 0;
	}

	return Math.max(1, value);
}

/** Render an annotation in preview space with editor drag and resize controls. */
export function AnnotationOverlay({
	annotation,
	isSelected,
	containerWidth,
	containerHeight,
	recordingRect,
	sceneTransform,
	interactionScale = 1,
	onPositionChange,
	onSizeChange,
	onClick,
	onContentChange,
	onDelete,
	onTextEditStart,
	zIndex,
	isSelectedBoost,
	timeMs,
	snapTargets = [],
	onFigureDataChange,
	onStyleChange,
}: AnnotationOverlayProps) {
	// Zoomy rotate handle: the angle shown while dragging, committed on release.
	const [liveRotation, setLiveRotation] = useState<number | null>(null);
	const figure: FigureData | undefined =
		annotation.figureData && liveRotation !== null
			? { ...annotation.figureData, rotation: liveRotation }
			: annotation.figureData;

	// Arrows turn via figureData (0..359); text and image pop-ups tilt via style.rotation (-180..180).
	const isArrow = annotation.type === "figure";
	const canTilt = annotation.type === "text" || annotation.type === "image";
	const popupTilt = canTilt ? (liveRotation ?? annotation.style?.rotation ?? 0) : 0;
	const startRotateDrag = (event: React.PointerEvent<HTMLDivElement>) => {
		if (isArrow ? !annotation.figureData || !onFigureDataChange : !canTilt || !onStyleChange)
			return;
		event.preventDefault();
		event.stopPropagation();
		const box = rndRef.current?.getSelfElement()?.getBoundingClientRect();
		if (!box) return;
		const cx = box.left + box.width / 2;
		const cy = box.top + box.height / 2;
		const pointerAngle = (x: number, y: number) => (Math.atan2(y - cy, x - cx) * 180) / Math.PI;
		const startPointer = pointerAngle(event.clientX, event.clientY);
		const startAngle = isArrow
			? getArrowAngle(annotation.figureData)
			: (annotation.style?.rotation ?? 0);
		const handle = event.currentTarget;
		handle.setPointerCapture(event.pointerId);
		let latest = startAngle;
		const onMove = (move: PointerEvent) => {
			let next = startAngle + (pointerAngle(move.clientX, move.clientY) - startPointer);
			if (move.shiftKey) next = Math.round(next / 15) * 15; // Shift = 15° steps
			const wrapped = ((Math.round(next) % 360) + 360) % 360;
			// Pop-ups read more naturally as -180..180 (e.g. -10° for a slight left tilt).
			latest = isArrow ? wrapped : wrapped > 180 ? wrapped - 360 : wrapped;
			setLiveRotation(latest);
		};
		const onUp = () => {
			handle.removeEventListener("pointermove", onMove);
			handle.removeEventListener("pointerup", onUp);
			handle.removeEventListener("pointercancel", onUp);
			setLiveRotation(null);
			if (latest === startAngle) return;
			if (isArrow && annotation.figureData) {
				onFigureDataChange?.(annotation.id, { ...annotation.figureData, rotation: latest });
			} else if (canTilt) {
				onStyleChange?.(annotation.id, { rotation: latest === 0 ? undefined : latest });
			}
		};
		handle.addEventListener("pointermove", onMove);
		handle.addEventListener("pointerup", onUp);
		handle.addEventListener("pointercancel", onUp);
	};
	const [guides, setGuides] = useState<{ x: number[]; y: number[] } | null>(null);
	const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);
	const te = useScopedT("editing");
	const safeRecordingRect =
		recordingRect.width > 0 && recordingRect.height > 0
			? recordingRect
			: { x: 0, y: 0, width: containerWidth, height: containerHeight };
	const sceneX = safeRecordingRect.x + (annotation.position.x / 100) * safeRecordingRect.width;
	const sceneY = safeRecordingRect.y + (annotation.position.y / 100) * safeRecordingRect.height;
	const sceneWidth = (annotation.size.width / 100) * safeRecordingRect.width;
	const sceneHeight = (annotation.size.height / 100) * safeRecordingRect.height;
	const x = sceneX * sceneTransform.scale + sceneTransform.x;
	const y = sceneY * sceneTransform.scale + sceneTransform.y;
	const width = sceneWidth * sceneTransform.scale;
	const height = sceneHeight * sceneTransform.scale;
	const sizeScale = (safeRecordingRect.width / BASE_PREVIEW_WIDTH) * sceneTransform.scale;

	const isDraggingRef = useRef(false);
	const dragOriginRef = useRef({ x, y });
	const rndRef = useRef<Rnd>(null);
	const textInputRef = useRef<HTMLTextAreaElement>(null);
	const [textDraft, setTextDraft] = useState<string | null>(null);
	const draftRef = useRef<string | null>(null);
	const isEditing = textDraft !== null;

	const finishTextEdit = () => {
		const draft = draftRef.current;
		if (draft === null) return;
		draftRef.current = null;
		setTextDraft(null);
		if (!draft.trim() && onDelete) onDelete(annotation.id);
		else if (draft !== annotation.content) onContentChange?.(annotation.id, draft);
	};
	const beginTextEdit = () => {
		if (isEditing || annotation.type !== "text" || !onContentChange) return;
		onClick(annotation.id);
		onTextEditStart?.();
		draftRef.current = annotation.content;
		setTextDraft(annotation.content);
	};

	useEffect(() => {
		if (!isEditing) return;
		textInputRef.current?.focus();
		textInputRef.current?.select();
	}, [isEditing]);

	// Zoomy liquid glass card (text only). Mirrors drawGlassPanel() in the exporter.
	const glass = annotation.type === "text" ? resolveGlass(annotation.style) : null;
	const glassStyle: CSSProperties | undefined = glass
		? getGlassPreviewStyle(glass, sizeScale)
		: undefined;
	// Zoomy in/out animation, driven by the playhead. Skipped while the pop-up is
	// selected, so the box never slides away from its drag/resize handles.
	// The tilt always shows (even while selected); only the in/out motion pauses.
	const animationStyle = getAnimationPreviewStyle(
		timeMs === undefined || isSelected ? STILL : getPopupAnimation(annotation, timeMs),
		width,
		height,
		popupTilt,
	);

	// The frame (recording area) in screen px, for snap guides.
	const frameRect = {
		x: safeRecordingRect.x * sceneTransform.scale + sceneTransform.x,
		y: safeRecordingRect.y * sceneTransform.scale + sceneTransform.y,
		width: safeRecordingRect.width * sceneTransform.scale,
		height: safeRecordingRect.height * sceneTransform.scale,
	};

	const textStyle: CSSProperties = {
		color: annotation.style.color,
		backgroundColor: glass ? "transparent" : annotation.style.backgroundColor,
		fontSize: `${annotation.style.fontSize * sizeScale}px`,
		fontFamily: annotation.style.fontFamily,
		fontWeight: annotation.style.fontWeight,
		fontStyle: annotation.style.fontStyle,
		textDecoration: annotation.style.textDecoration,
		textAlign: annotation.style.textAlign,
		wordBreak: "break-word",
		whiteSpace: "pre-wrap",
		boxDecorationBreak: "clone",
		WebkitBoxDecorationBreak: "clone",
		padding: "0.1em 0.2em",
		borderRadius: getSquircleCssRadius(4 * sizeScale),
		lineHeight: "1.4",
	};

	const screenRectToRecordingPercent = (rect: Rect) => {
		const nextSceneX = (rect.x - sceneTransform.x) / sceneTransform.scale;
		const nextSceneY = (rect.y - sceneTransform.y) / sceneTransform.scale;
		const nextSceneWidth = rect.width / sceneTransform.scale;
		const nextSceneHeight = rect.height / sceneTransform.scale;

		return {
			position: {
				x:
					((nextSceneX - safeRecordingRect.x) / Math.max(1, safeRecordingRect.width)) *
					100,
				y:
					((nextSceneY - safeRecordingRect.y) / Math.max(1, safeRecordingRect.height)) *
					100,
			},
			size: {
				width: positivePercent(
					(nextSceneWidth / Math.max(1, safeRecordingRect.width)) * 100,
				),
				height: positivePercent(
					(nextSceneHeight / Math.max(1, safeRecordingRect.height)) * 100,
				),
			},
		};
	};

	const renderArrow = () => {
		const direction = annotation.figureData?.arrowDirection || "right";
		const color = annotation.figureData?.color || "#2563EB";
		const strokeWidth = annotation.figureData?.strokeWidth || 4;

		// Zoomy: any angle / curved arrows use the shared custom geometry.
		if (figure && isCustomArrow(figure)) {
			return <CustomArrow figure={figure} color={color} strokeWidth={strokeWidth} />;
		}
		const ArrowComponent = getArrowComponent(direction);
		return <ArrowComponent color={color} strokeWidth={strokeWidth} />;
	};

	const renderContent = () => {
		switch (annotation.type) {
			case "text":
				if (annotation.style.cardLayout === "label" && !isEditing) {
					// Zoomy soft label card. Mirrors renderLabelCard() in the exporter.
					const m = getLabelCardMetrics(annotation);
					const px = (value: number) => `${value * sizeScale}px`;
					const family = annotation.style.fontFamily || APPLE_FONT_STACK;
					const { label, title, note } = splitLabelCard(annotation.content);
					const icon = annotation.style.icon?.trim();
					const accent = annotation.style.iconTileColor || "#6B5BD6";
					const showHeader = !!label || m.tileSize > 0;
					return (
						<div
							className="flex h-full w-full flex-col justify-center"
							data-annotation-text
							style={{
								padding: px(m.padding),
								color: annotation.style.color,
								fontFamily: family,
								lineHeight: m.lineHeight,
								textAlign: "left",
							}}
						>
							{showHeader && (
								<div
									className="flex items-center"
									style={{
										gap: px(m.tileGap),
										minHeight: px(
											Math.max(m.tileSize, m.labelSize * m.lineHeight),
										),
										marginBottom: title || note ? px(m.headerGap) : 0,
									}}
								>
									{m.tileSize > 0 && (
										<div
											aria-hidden
											className="flex flex-none items-center justify-center"
											style={{
												width: px(m.tileSize),
												height: px(m.tileSize),
												borderRadius: px(m.tileRadius),
												background: "rgba(0,0,0,0.045)",
												fontSize: px(m.tileSize * 0.55),
												lineHeight: 1,
											}}
										>
											{icon || (
												<span
													style={{
														width: px(m.tileSize * 0.4),
														height: px(m.tileSize * 0.4),
														borderRadius: "50%",
														border: `${px(m.tileSize * 0.085)} solid ${accent}`,
														boxSizing: "border-box",
													}}
												/>
											)}
										</div>
									)}
									{label && (
										<span
											className="min-w-0 truncate"
											style={{
												fontFamily: LABEL_FONT_STACK,
												fontWeight: 500,
												fontSize: px(m.labelSize),
												letterSpacing: `${m.labelSpacing}em`,
												textTransform: "uppercase",
												opacity: m.labelOpacity,
											}}
										>
											{label}
										</span>
									)}
								</div>
							)}
							{title && (
								<p
									style={{
										margin: 0,
										fontSize: px(m.titleSize),
										fontWeight:
											annotation.style.fontWeight === "bold" ? 600 : 500,
										whiteSpace: "pre-wrap",
										wordBreak: "break-word",
									}}
								>
									{title}
								</p>
							)}
							{note && (
								<p
									style={{
										margin: 0,
										marginTop: px(m.noteSize * 0.5),
										fontSize: px(m.noteSize),
										opacity: m.noteOpacity,
										whiteSpace: "pre-wrap",
										wordBreak: "break-word",
									}}
								>
									{note}
								</p>
							)}
						</div>
					);
				}
				if (annotation.style.cardLayout === "apple" && !isEditing) {
					// Zoomy Apple notification. Mirrors renderAppleCard() in the exporter.
					const m = getAppleCardMetrics(annotation);
					const px = (value: number) => `${value * sizeScale}px`;
					const family = annotation.style.fontFamily || APPLE_FONT_STACK;
					const [titleText = "", ...bodyLines] = (annotation.content ?? "").split("\n");
					const time = annotation.style.timeLabel ?? "now";
					const tileColor = annotation.style.iconTileColor || "#0A84FF";
					const icon = annotation.style.icon?.trim();
					return (
						<div
							className="flex h-full w-full items-center"
							style={{
								padding: px(m.padding),
								gap: px(m.gap),
								color: annotation.style.color,
								fontFamily: family,
								lineHeight: m.lineHeight,
							}}
						>
							<div
								aria-hidden
								className="flex flex-none items-center justify-center"
								style={{
									width: px(m.tileSize),
									height: px(m.tileSize),
									borderRadius: px(m.tileRadius),
									background: `linear-gradient(180deg, ${shadeHex(tileColor, 0.18)}, ${shadeHex(tileColor, -0.08)})`,
									color: "#FFFFFF",
									fontSize: px(m.tileSize * (icon ? 0.58 : 0.5)),
									fontWeight: 700,
									lineHeight: 1,
								}}
							>
								{icon || Array.from(titleText.trim())[0]?.toUpperCase() || "•"}
							</div>
							<div className="min-w-0 flex-1" data-annotation-text>
								<div
									className="flex items-baseline"
									style={{ gap: px(m.gap * 0.6) }}
								>
									<span
										className="min-w-0 flex-1 truncate"
										style={{ fontSize: px(m.titleSize), fontWeight: 600 }}
									>
										{titleText}
									</span>
									{time && (
										<span
											className="flex-none"
											style={{
												fontSize: px(m.timeSize),
												opacity: m.timeOpacity,
											}}
										>
											{time}
										</span>
									)}
								</div>
								{bodyLines.length > 0 && (
									<p
										style={{
											margin: 0,
											fontSize: px(m.bodySize),
											opacity: m.bodyOpacity,
											whiteSpace: "pre-wrap",
											wordBreak: "break-word",
										}}
									>
										{bodyLines.join("\n")}
									</p>
								)}
							</div>
						</div>
					);
				}
				if (isRichCard(annotation) && !isEditing) {
					// Zoomy card: icon + title/subtitle. Mirrors renderRichCard() in the exporter.
					const m = getRichCardMetrics(annotation);
					const { title, body } = splitTitle(annotation);
					const px = (value: number) => `${value * sizeScale}px`;
					const base: CSSProperties = {
						color: annotation.style.color,
						fontFamily: annotation.style.fontFamily,
						fontStyle: annotation.style.fontStyle,
						textAlign: annotation.style.textAlign,
						lineHeight: m.lineHeight,
						whiteSpace: "pre-wrap",
						wordBreak: "break-word",
						margin: 0,
					};
					return (
						<div
							className="flex h-full w-full items-center"
							style={{ padding: px(m.padding), gap: px(m.iconGap) }}
						>
							{annotation.style.icon?.trim() && (
								<span
									aria-hidden
									style={{
										flex: "none",
										width: px(m.iconSize),
										fontSize: px(m.iconSize * 0.85),
										lineHeight: 1,
										textAlign: "center",
									}}
								>
									{annotation.style.icon.trim()}
								</span>
							)}
							<div className="min-w-0 flex-1" data-annotation-text>
								{title !== null && (
									<p
										style={{
											...base,
											fontSize: px(m.titleSize),
											fontWeight: "bold",
										}}
									>
										{title}
									</p>
								)}
								{(body || title === null) && (
									<p
										style={{
											...base,
											fontSize: px(
												title !== null ? m.subtitleSize : m.titleSize,
											),
											fontWeight:
												title !== null
													? "normal"
													: annotation.style.fontWeight,
											opacity: title !== null ? m.subtitleOpacity : 1,
										}}
									>
										{body}
									</p>
								)}
							</div>
						</div>
					);
				}
				return (
					<div
						className="w-full min-h-full flex items-center"
						style={{
							justifyContent:
								annotation.style.textAlign === "left"
									? "flex-start"
									: annotation.style.textAlign === "right"
										? "flex-end"
										: "center",
							padding: `${8 * sizeScale}px`,
						}}
					>
						{isEditing ? (
							<textarea
								ref={textInputRef}
								aria-label={te("editAnnotationText", "Edit annotation text")}
								data-annotation-text-editor
								value={textDraft}
								onChange={(event) => {
									draftRef.current = event.target.value;
									setTextDraft(event.target.value);
								}}
								onBlur={finishTextEdit}
								onPointerDown={(event) => event.stopPropagation()}
								onClick={(event) => event.stopPropagation()}
								onKeyDown={(event) => {
									event.stopPropagation();
									if (event.nativeEvent.isComposing) return;
									if (
										event.key === "Escape" ||
										(event.key === "Enter" && (event.ctrlKey || event.metaKey))
									) {
										event.preventDefault();
										finishTextEdit();
										rndRef.current?.getSelfElement()?.focus();
									}
								}}
								style={{
									...textStyle,
									width: "100%",
									minHeight: "1.4em",
									height: `${Math.max(height - 16 * sizeScale, (textDraft.split("\n").length + 1) * annotation.style.fontSize * sizeScale * 1.4)}px`,
									resize: "none",
									border: 0,
									outline: "none",
									overflow: "auto",
									cursor: "text",
								}}
							/>
						) : (
							<span data-annotation-text style={{ ...textStyle, maxWidth: "100%" }}>
								{annotation.content}
							</span>
						)}
					</div>
				);

			case "image":
				if (annotation.content && annotation.content.startsWith("data:image")) {
					return (
						<img
							src={annotation.content}
							alt={te("annotation", "Annotation")}
							className="w-full h-full object-contain"
							draggable={false}
						/>
					);
				}
				return (
					<div className="w-full h-full flex items-center justify-center text-muted-foreground text-sm">
						{te("noImage", "No image")}
					</div>
				);

			case "figure":
				if (!annotation.figureData) {
					return (
						<div className="w-full h-full flex items-center justify-center text-muted-foreground text-sm">
							{te("noArrowData", "No arrow data")}
						</div>
					);
				}

				return (
					<div
						className="w-full h-full flex items-center justify-center"
						style={{ padding: `${8 * sizeScale}px` }}
					>
						{renderArrow()}
					</div>
				);

			case "blur": {
				const currentBlurStrength = annotation.blurIntensity ?? BLUR_ANNOTATION_STRENGTH;
				const blurPx = currentBlurStrength * sizeScale;
				const blurStyle = `blur(${blurPx}px)`;

				return (
					<div
						data-blur-redaction
						className="h-full w-full bg-slate-400/10"
						style={{
							backdropFilter: blurStyle,
							WebkitBackdropFilter: blurStyle,
							backgroundColor: annotation.blurColor || "transparent",
							borderRadius: 0,
						}}
					/>
				);
			}

			default:
				return null;
		}
	};

	return (
		<Rnd
			ref={rndRef}
			tabIndex={0}
			aria-label={
				annotation.type === "text"
					? te("textAnnotation", "Text annotation")
					: te("annotation", "Annotation")
			}
			onDoubleClick={beginTextEdit}
			disableDragging={isEditing}
			cancel="textarea,[data-rotate-handle]"
			data-annotation-id={annotation.id}
			position={{ x, y }}
			size={{ width, height }}
			minWidth={Math.max(1, safeRecordingRect.width * sceneTransform.scale * 0.01)}
			minHeight={Math.max(1, safeRecordingRect.height * sceneTransform.scale * 0.01)}
			scale={interactionScale}
			onDragStart={(_event, data) => {
				dragOriginRef.current = { x: data.x, y: data.y };
				onClick(annotation.id);
				isDraggingRef.current = true;
			}}
			onDrag={(_e, d) => {
				// Zoomy snap guides: show the lines this box will snap to on release.
				const snap = computeSnap({ x: d.x, y: d.y, width, height }, frameRect, snapTargets);
				setDragPos({ x: d.x, y: d.y });
				setGuides(
					snap.guidesX.length || snap.guidesY.length
						? { x: snap.guidesX, y: snap.guidesY }
						: null,
				);
			}}
			onDragStop={(_e, d) => {
				setGuides(null);
				setDragPos(null);
				const origin = dragOriginRef.current;
				if (Math.hypot(d.x - origin.x, d.y - origin.y) * interactionScale < 2) {
					rndRef.current?.updatePosition(origin);
				} else {
					const snap = computeSnap(
						{ x: d.x, y: d.y, width, height },
						frameRect,
						snapTargets,
					);
					rndRef.current?.updatePosition({ x: snap.x, y: snap.y });
					const next = screenRectToRecordingPercent({
						x: snap.x,
						y: snap.y,
						width,
						height,
					});
					onPositionChange(annotation.id, next.position);
				}

				// Reset dragging flag after a short delay to prevent click event
				setTimeout(() => {
					isDraggingRef.current = false;
				}, 100);
			}}
			onResizeStop={(_e, _direction, ref, _delta, position) => {
				const next = screenRectToRecordingPercent({
					x: position.x,
					y: position.y,
					width: ref.offsetWidth,
					height: ref.offsetHeight,
				});
				onPositionChange(annotation.id, next.position);
				onSizeChange(annotation.id, next.size);
			}}
			onClick={() => {
				if (isDraggingRef.current) return;
				onClick(annotation.id);
			}}
			bounds="parent"
			className={cn(
				// Camera transforms and redaction bounds must update on the same frame.
				"cursor-move transition-none",
				isSelected && "ring-2 ring-[#2563EB] ring-offset-2 ring-offset-transparent",
			)}
			style={{
				zIndex: isSelectedBoost ? zIndex + 1000 : zIndex, // Boost selected annotation to ensure it's on top
				pointerEvents: "auto",
				// Selection chrome must not shrink or tint the pixels being censored.
				outline: isSelected ? "2px solid rgba(37, 99, 235, 0.8)" : "none",
				backgroundColor:
					isSelected && annotation.type !== "blur"
						? "rgba(37, 99, 235, 0.1)"
						: "transparent",
				boxShadow: isSelected ? "0 0 0 1px rgba(37, 99, 235, 0.35)" : "none",
			}}
			enableResizing={{
				topLeft: isSelected && !isEditing,
				topRight: isSelected && !isEditing,
				bottomLeft: isSelected && !isEditing,
				bottomRight: isSelected && !isEditing,
				top: false,
				right: false,
				bottom: false,
				left: false,
			}}
			resizeHandleComponent={{
				topLeft: <span data-annotation-resize="top-left" className="block size-full" />,
				topRight: <span data-annotation-resize="top-right" className="block size-full" />,
				bottomLeft: (
					<span data-annotation-resize="bottom-left" className="block size-full" />
				),
				bottomRight: (
					<span data-annotation-resize="bottom-right" className="block size-full" />
				),
			}}
			resizeHandleClasses={{
				topLeft: "rounded-full",
				topRight: "rounded-full",
				bottomLeft: "rounded-full",
				bottomRight: "rounded-full",
			}}
			resizeHandleStyles={{
				topLeft: {
					width: "12px",
					height: "12px",
					backgroundColor: isSelected ? "white" : "transparent",
					border: isSelected ? "2px solid #2563EB" : "none",
					borderRadius: "50%",
					left: "-6px",
					top: "-6px",
					cursor: "nwse-resize",
				},
				topRight: {
					width: "12px",
					height: "12px",
					backgroundColor: isSelected ? "white" : "transparent",
					border: isSelected ? "2px solid #2563EB" : "none",
					borderRadius: "50%",
					right: "-6px",
					top: "-6px",
					cursor: "nesw-resize",
				},
				bottomLeft: {
					width: "12px",
					height: "12px",
					backgroundColor: isSelected ? "white" : "transparent",
					border: isSelected ? "2px solid #2563EB" : "none",
					borderRadius: "50%",
					left: "-6px",
					bottom: "-6px",
					cursor: "nesw-resize",
				},
				bottomRight: {
					width: "12px",
					height: "12px",
					backgroundColor: isSelected ? "white" : "transparent",
					border: isSelected ? "2px solid #2563EB" : "none",
					borderRadius: "50%",
					right: "-6px",
					bottom: "-6px",
					cursor: "nwse-resize",
				},
			}}
		>
			<div
				className={cn(
					"w-full h-full",
					annotation.type !== "blur" && "rounded-lg",
					annotation.type === "text" && "bg-transparent",
					annotation.type === "image" && "bg-transparent",
					annotation.type === "figure" && "bg-transparent",
					isSelected && !glass && "shadow-lg",
				)}
				style={{ ...glassStyle, ...animationStyle }}
			>
				{renderContent()}
			</div>
			{/* Zoomy rotate handle for arrows: drag the circle to turn the arrow. */}
			{isSelected && ((isArrow && onFigureDataChange) || (canTilt && onStyleChange)) && (
				<div
					className="pointer-events-none absolute left-1/2 flex -translate-x-1/2 flex-col items-center"
					style={{ top: -36 }}
				>
					<div
						data-rotate-handle
						role="slider"
						tabIndex={-1}
						aria-label={
							isArrow
								? te("arrowRotate", "Rotate arrow")
								: te("popupRotate", "Tilt pop-up")
						}
						aria-valuemin={isArrow ? 0 : -180}
						aria-valuemax={isArrow ? 359 : 180}
						aria-valuenow={isArrow ? getArrowAngle(figure) : popupTilt}
						title={`${isArrow ? getArrowAngle(figure) : popupTilt}°`}
						onPointerDown={startRotateDrag}
						onClick={(event) => event.stopPropagation()}
						className="pointer-events-auto flex size-[22px] cursor-grab items-center justify-center rounded-full border-2 border-[#2563EB] bg-white text-[#2563EB] shadow active:cursor-grabbing"
					>
						<svg viewBox="0 0 24 24" className="size-3.5" fill="none" aria-hidden>
							<path
								d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5"
								stroke="currentColor"
								strokeWidth={2.6}
								strokeLinecap="round"
								strokeLinejoin="round"
							/>
						</svg>
					</div>
					<div className="h-[14px] w-[2px] bg-[#2563EB]" />
					{liveRotation !== null && (
						<div className="absolute -top-7 rounded-md bg-black/75 px-1.5 py-0.5 text-[11px] tabular-nums text-white">
							{liveRotation}°
						</div>
					)}
				</div>
			)}
			{/* Zoomy snap guides, drawn across the whole preview while dragging. */}
			{guides && dragPos && (
				<div aria-hidden className="pointer-events-none absolute inset-0">
					{guides.x.map((gx) => (
						<div
							key={`gx-${gx}`}
							className="absolute bg-pink-500"
							style={{
								left: gx - dragPos.x,
								top: -dragPos.y - 4000,
								width: 1,
								height: 9000,
							}}
						/>
					))}
					{guides.y.map((gy) => (
						<div
							key={`gy-${gy}`}
							className="absolute bg-pink-500"
							style={{
								top: gy - dragPos.y,
								left: -dragPos.x - 4000,
								height: 1,
								width: 9000,
							}}
						/>
					))}
				</div>
			)}
		</Rnd>
	);
}
