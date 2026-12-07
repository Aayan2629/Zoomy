/**
 * Zoomy's three side-bar tabs: Pop-ups, Arrows and Sounds.
 * (Originally one "Pop-ups" tab; split so each has room to breathe.)
 *
 *  1. Designs gallery: click a design to drop a pop-up at the playhead in that look.
 *  2. Arrows: one click adds an arrow pointing that way (fine-tune the angle after).
 *  3. Default design: what the "A" key and the toolbar's Text button use.
 *  4. In this video: every pop-up, in time order; click to jump to it and edit.
 *
 * Adding/jumping goes through lib/popupEvents so this panel stays simple.
 */
import { type CSSProperties, useEffect, useRef, useState } from "react";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import { useScopedT } from "@/contexts/I18nContext";
import { getAssetPath } from "@/lib/assetPath";
import {
	deleteCustomPopupImage,
	type Entrance,
	MAX_IMAGE_BYTES,
	readImageFile,
	saveCustomPopupImage,
	setEntrance,
	useCustomPopupImages,
	useEntrance,
} from "@/lib/customPopups";
import { getArrowAngle, getArrowSvgPath } from "@/lib/exporter/arrowGeometry";
import { getGlassPreviewStyle, getPopupAnimation, resolveGlass } from "@/lib/exporter/glassCard";
import { shadeHex } from "@/lib/exporter/richCard";
import { requestAddPopup, requestAddSound, requestFocusPopup } from "@/lib/popupEvents";
import { type PopupPreset, setDefaultPopupPreset, usePopupPresets } from "@/lib/popupPresets";
import {
	SOUND_EFFECTS,
	type SoundEffect,
	setPopupSoundsEnabled,
	usePopupSoundsEnabled,
} from "@/lib/soundEffects";
import { cn } from "@/lib/utils";
import {
	type AnnotationRegion,
	type AnnotationTextStyle,
	DEFAULT_ANNOTATION_STYLE,
	type PopupAnimation,
} from "../types";

type Props = {
	annotationRegions: AnnotationRegion[];
	selectedAnnotationId?: string | null;
};

/** A tiny live preview of a design on a colourful backdrop. */
function DesignThumb({ preset }: { preset: PopupPreset }) {
	const style: AnnotationTextStyle = { ...DEFAULT_ANNOTATION_STYLE, ...preset.style };
	const glass = resolveGlass(style);
	const scale = 0.32; // the thumb is ~1/3 of a 1920-wide frame's card size
	const card: CSSProperties = {
		...(glass
			? getGlassPreviewStyle(glass, scale)
			: {
					background:
						style.backgroundColor && style.backgroundColor !== "transparent"
							? style.backgroundColor
							: "transparent",
					borderRadius: 6,
				}),
		color: style.color,
		fontFamily: style.fontFamily,
	};
	const isApple = style.cardLayout === "apple";
	return (
		<div
			className="relative flex h-20 w-full items-center justify-center overflow-hidden rounded-xl"
			style={{
				// A busy, colourful backdrop so the glass blur is visible in the thumb.
				background:
					"radial-gradient(circle at 20% 30%, #ff7a59 0, transparent 45%), radial-gradient(circle at 80% 70%, #4f7cff 0, transparent 50%), radial-gradient(circle at 60% 20%, #ffd166 0, transparent 40%), #1f2937",
			}}
		>
			<div
				className="flex max-w-[88%] items-center gap-1.5 px-2 py-1.5"
				style={{ ...card, minWidth: isApple ? "82%" : undefined }}
			>
				{isApple ? (
					<>
						<div
							className="flex size-5 flex-none items-center justify-center rounded-[5px] text-[11px]"
							style={{
								background: `linear-gradient(180deg, ${shadeHex(style.iconTileColor ?? "#0A84FF", 0.18)}, ${shadeHex(style.iconTileColor ?? "#0A84FF", -0.08)})`,
							}}
						>
							{style.icon}
						</div>
						<div className="min-w-0 flex-1 leading-tight">
							<div className="flex justify-between text-[9px] font-semibold">
								<span className="truncate">Message</span>
								<span className="ml-1 opacity-50 font-normal">
									{style.timeLabel ?? "now"}
								</span>
							</div>
							<div className="truncate text-[8px] opacity-80">See you at 5 👋</div>
						</div>
					</>
				) : (
					<>
						{style.icon && (
							<span className="text-[12px] leading-none">{style.icon}</span>
						)}
						<span
							className="truncate text-[10px] leading-tight"
							style={{ fontWeight: style.fontWeight === "bold" ? 700 : 500 }}
						>
							{preset.name}
						</span>
					</>
				)}
			</div>
		</div>
	);
}

const ARROW_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];
const ARROW_COLORS = ["#2563EB", "#FF3B30", "#FFCC00", "#34C759", "#FFFFFF", "#111111"];
const ARROW_WIDTHS = [
	{ value: 3, key: "arrowThin", label: "Thin" },
	{ value: 5, key: "arrowMedium", label: "Medium" },
	{ value: 8, key: "arrowThick", label: "Thick" },
] as const;

function formatTime(ms: number) {
	const total = Math.max(0, Math.floor(ms / 1000));
	return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** Small arrow drawing used on buttons. */
function ArrowGlyph({
	rotation,
	curve,
	color,
}: {
	rotation: number;
	curve?: number;
	color?: string;
}) {
	return (
		<svg viewBox="0 0 100 100" className="size-7" aria-hidden>
			<path
				d={getArrowSvgPath({
					arrowDirection: "right",
					color: "",
					strokeWidth: 8,
					rotation,
					curve,
				})}
				stroke={color ?? "currentColor"}
				strokeWidth={8}
				strokeLinecap="round"
				strokeLinejoin="round"
				fill="none"
			/>
		</svg>
	);
}

/** "In this video" list: click an item to jump to it and select it. */
function InVideoList({
	title,
	empty,
	regions,
	selectedId,
	iconFor,
	labelFor,
}: {
	title: string;
	empty: string;
	regions: AnnotationRegion[];
	selectedId?: string | null;
	iconFor: (region: AnnotationRegion) => string;
	labelFor: (region: AnnotationRegion) => string;
}) {
	return (
		<section className="space-y-2">
			<h3 className="text-sm font-semibold text-foreground">
				{title}{" "}
				<span className="font-normal text-muted-foreground">({regions.length})</span>
			</h3>
			{regions.length === 0 ? (
				<p className="text-xs text-muted-foreground">{empty}</p>
			) : (
				<ul className="space-y-1">
					{regions.map((region) => (
						<li key={region.id}>
							<button
								type="button"
								onClick={() => requestFocusPopup(region.id, region.startMs)}
								className={cn(
									"flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs hover:bg-foreground/5",
									region.id === selectedId && "bg-foreground/10",
								)}
							>
								<span className="w-5 flex-none text-center">{iconFor(region)}</span>
								<span className="min-w-0 flex-1 truncate text-foreground">
									{labelFor(region)}
								</span>
								<span className="flex-none tabular-nums text-muted-foreground">
									{formatTime(region.startMs)}
								</span>
							</button>
						</li>
					))}
				</ul>
			)}
		</section>
	);
}

const byStart = (a: AnnotationRegion, b: AnnotationRegion) => a.startMs - b.startMs;

// ================================================================= Make your own

const ENTRANCES: { value: PopupAnimation; key: string; label: string }[] = [
	{ value: "pop", key: "animPop", label: "Pop" },
	{ value: "slide", key: "animSlide", label: "Slide" },
	{ value: "spring", key: "animSpring", label: "Apple spring" },
	{ value: "spin", key: "animSpin", label: "Spin pop" },
	{ value: "bounce", key: "animBounce", label: "Bounce" },
	{ value: "scale", key: "animScale", label: "Grow" },
	{ value: "fade", key: "animFade", label: "Fade" },
	{ value: "none", key: "animNone", label: "None" },
];

/** A little card that plays the chosen entrance on a loop, using the real animation code. */
function EntrancePreview({ entrance }: { entrance: Entrance }) {
	const boxRef = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const loopMs = Math.max(1600, entrance.ms * 2 + 1200);
		// A fake pop-up that is on screen from 200ms to loopMs-200 of each loop.
		const fake: AnnotationRegion = {
			id: "preview",
			type: "text",
			content: "",
			startMs: 200,
			endMs: loopMs - 200,
			position: { x: 35, y: 30 },
			size: { width: 30, height: 40 },
			zIndex: 0,
			style: {
				...DEFAULT_ANNOTATION_STYLE,
				animation: entrance.animation,
				animationFrom: entrance.from,
				animationMs: entrance.ms,
			},
		};
		let frame = 0;
		const start = performance.now();
		const tick = (now: number) => {
			const box = boxRef.current;
			if (box) {
				const state = getPopupAnimation(fake, (now - start) % loopMs);
				// Box is 30% of the preview wide/40% tall; offsets are fractions of that.
				box.style.opacity = String(state.alpha);
				box.style.transform = `translate(${state.offsetX * 100}%, ${state.offsetY * 100}%) rotate(${state.rotate}deg) scale(${state.scale})`;
			}
			frame = requestAnimationFrame(tick);
		};
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	}, [entrance]);
	return (
		<div
			className="relative h-24 overflow-hidden rounded-xl"
			style={{
				background:
					"radial-gradient(circle at 20% 30%, #ff7a59 0, transparent 45%), radial-gradient(circle at 80% 70%, #4f7cff 0, transparent 50%), #1f2937",
			}}
			aria-hidden
		>
			<div
				ref={boxRef}
				className="absolute left-[35%] top-[30%] flex h-[40%] w-[30%] items-center justify-center rounded-lg text-[10px] font-semibold text-black"
				style={{
					background: "rgba(255,255,255,0.75)",
					backdropFilter: "blur(6px)",
					boxShadow: "0 4px 14px rgba(0,0,0,0.25)",
				}}
			>
				Pop-up
			</div>
		</div>
	);
}

function MakeYourOwn() {
	const te = useScopedT("editing");
	const entrance = useEntrance();
	const myImages = useCustomPopupImages();
	const fileRef = useRef<HTMLInputElement>(null);
	const [dragging, setDragging] = useState(false);
	const entranceStyle = {
		animation: entrance.animation,
		animationFrom: entrance.from,
		animationMs: entrance.ms,
	};

	const addImage = (image: { dataUrl: string; width: number; height: number }) =>
		requestAddPopup("image", { image, style: entranceStyle });

	const handleFiles = async (files: FileList | null) => {
		for (const file of Array.from(files ?? [])) {
			try {
				const image = await readImageFile(file);
				addImage(image);
				// Remember it for next time (big files are added but not remembered).
				const remembered =
					file.size <= MAX_IMAGE_BYTES &&
					saveCustomPopupImage({ ...image, name: file.name.replace(/\.[^.]+$/, "") });
				if (!remembered) {
					toast.info(
						te(
							"myPopupTooBig",
							"Added to your video, but too big to keep in My pop-ups.",
						),
					);
				}
			} catch {
				toast.error(te("myPopupNotImage", "That file isn't an image Zoomy can use."));
			}
		}
	};

	return (
		<section className="space-y-3">
			<h3 className="text-sm font-semibold text-foreground">
				{te("makeYourOwn", "Make your own")}
			</h3>

			{/* How it comes in */}
			<div className="space-y-2 rounded-2xl border border-foreground/10 p-2.5">
				<div className="text-xs font-medium text-foreground">
					{te("entranceTitle", "How it comes in")}
				</div>
				<EntrancePreview entrance={entrance} />
				<div className="grid grid-cols-4 gap-1">
					{ENTRANCES.map((option) => (
						<button
							key={option.value}
							type="button"
							onClick={() => setEntrance({ animation: option.value })}
							className={cn(
								"h-8 rounded-lg border border-foreground/10 px-1 text-[11px] hover:bg-foreground/5",
								entrance.animation === option.value &&
									"border-[#2563EB] text-[#2563EB]",
							)}
						>
							{te(option.key, option.label)}
						</button>
					))}
				</div>
				<div className="grid grid-cols-5 gap-1">
					{(["auto", "left", "right", "top", "bottom"] as const).map((side) => (
						<button
							key={side}
							type="button"
							disabled={
								!["slide", "bounce", "spring", "spin"].includes(entrance.animation)
							}
							onClick={() => setEntrance({ from: side })}
							title={te(
								`animFrom${side[0].toUpperCase()}${side.slice(1)}`,
								side === "auto" ? "Nearest side" : `From ${side}`,
							)}
							className={cn(
								"h-8 rounded-lg border border-foreground/10 text-sm hover:bg-foreground/5 disabled:opacity-30",
								entrance.from === side && "border-[#2563EB] text-[#2563EB]",
							)}
						>
							{{ auto: "◎", left: "←", right: "→", top: "↑", bottom: "↓" }[side]}
						</button>
					))}
				</div>
				<div className="space-y-1.5">
					<div className="flex justify-between text-xs">
						<span className="text-foreground">{te("animSpeed", "Speed")}</span>
						<span className="tabular-nums text-muted-foreground">
							{(entrance.ms / 1000).toFixed(2)}s
						</span>
					</div>
					<Slider
						aria-label={te("animSpeed", "Speed")}
						value={[entrance.ms]}
						min={150}
						max={1500}
						step={10}
						onValueChange={([ms]) => setEntrance({ ms })}
					/>
				</div>
			</div>

			{/* Add your own */}
			<div
				onDragOver={(event) => {
					event.preventDefault();
					setDragging(true);
				}}
				onDragLeave={() => setDragging(false)}
				onDrop={(event) => {
					event.preventDefault();
					setDragging(false);
					void handleFiles(event.dataTransfer.files);
				}}
				className={cn(
					"grid grid-cols-2 gap-2 rounded-2xl",
					dragging && "outline outline-2 outline-dashed outline-[#2563EB]",
				)}
			>
				<input
					ref={fileRef}
					type="file"
					accept="image/png,image/jpeg,image/gif,image/webp"
					multiple
					className="hidden"
					onChange={(event) => {
						void handleFiles(event.target.files);
						event.target.value = "";
					}}
				/>
				<button
					type="button"
					onClick={() => fileRef.current?.click()}
					className="flex h-16 flex-col items-center justify-center gap-0.5 rounded-xl border border-dashed border-foreground/25 text-xs hover:bg-foreground/5"
				>
					<span className="text-base">🖼️</span>
					{te("uploadPopup", "Upload image")}
				</button>
				<button
					type="button"
					onClick={() =>
						requestAddPopup("text", {
							preset: {
								id: "blank",
								name: "",
								style: { glass: "light", color: "#000000", fontWeight: "bold" },
							},
							style: entranceStyle,
						})
					}
					className="flex h-16 flex-col items-center justify-center gap-0.5 rounded-xl border border-dashed border-foreground/25 text-xs hover:bg-foreground/5"
				>
					<span className="text-base">✏️</span>
					{te("blankCard", "Blank card")}
				</button>
			</div>
			<p className="text-xs text-muted-foreground">
				{te(
					"makeYourOwnHint",
					"PNGs with see-through backgrounds work great. You can also drag images in here. Style a blank card, then press “Save this design” in its settings to keep it.",
				)}
			</p>

			{/* My pop-ups (uploaded images) */}
			{myImages.length > 0 && (
				<div className="space-y-2">
					<div className="text-xs font-medium text-foreground">
						{te("myPopups", "My pop-ups")}
					</div>
					<div className="grid grid-cols-3 gap-2">
						{myImages.map((image) => (
							<div key={image.id} className="group relative">
								<button
									type="button"
									onClick={() => addImage(image)}
									title={image.name}
									aria-label={`${te("popupAddDesign", "Add")}: ${image.name}`}
									className="flex h-16 w-full items-center justify-center overflow-hidden rounded-xl border border-foreground/10 bg-[repeating-conic-gradient(rgba(127,127,127,0.18)_0_25%,transparent_0_50%)] bg-[length:12px_12px] p-1 hover:border-foreground/30"
								>
									<img
										src={image.dataUrl}
										alt=""
										className="max-h-full max-w-full object-contain"
										draggable={false}
									/>
								</button>
								<button
									type="button"
									aria-label={te("popupDeleteDesign", "Delete design")}
									onClick={() => deleteCustomPopupImage(image.id)}
									className="absolute -right-1 -top-1 hidden size-5 items-center justify-center rounded-full bg-foreground/70 text-[11px] text-background group-hover:flex"
								>
									×
								</button>
							</div>
						))}
					</div>
				</div>
			)}
		</section>
	);
}

// ================================================================= Pop-ups tab

export function PopupsPanel({ annotationRegions, selectedAnnotationId }: Props) {
	const te = useScopedT("editing");
	const { presets, defaultId } = usePopupPresets();
	const soundsOn = usePopupSoundsEnabled();
	const popups = annotationRegions
		.filter((region) => region.type === "text" || region.type === "image")
		.sort(byStart);

	return (
		<div className="space-y-6">
			<p className="text-xs leading-relaxed text-muted-foreground">
				{te(
					"popupsIntro",
					"Pick a design to add it where the playhead is. Then drag it on the video, and drag its block on the timeline to change when it shows.",
				)}
			</p>

			<MakeYourOwn />

			<section className="space-y-3">
				<div className="flex items-center justify-between">
					<h3 className="text-sm font-semibold text-foreground">
						{te("popupDesigns", "Designs")}
					</h3>
					<label className="flex items-center gap-2 text-xs text-muted-foreground">
						{te("popupPlaySound", "Play sound")}
						<Switch
							checked={soundsOn}
							onCheckedChange={setPopupSoundsEnabled}
							aria-label={te(
								"popupSoundsWithPopupsLong",
								"Play each design's sound when you add it",
							)}
						/>
					</label>
				</div>
				<div className="grid grid-cols-2 gap-2">
					{presets.map((preset) => (
						<button
							key={preset.id}
							type="button"
							onClick={() => {
								requestAddPopup("text", { preset });
								// The design's sound lands at the same moment, if sounds are on.
								if (soundsOn && preset.sound) requestAddSound(preset.sound);
							}}
							className="group space-y-1.5 rounded-2xl border border-foreground/10 p-1.5 text-left transition hover:border-foreground/30 hover:bg-foreground/5"
							aria-label={`${te("popupAddDesign", "Add")}: ${preset.name}`}
						>
							<DesignThumb preset={preset} />
							<div className="flex items-center justify-between px-1 text-xs">
								<span className="truncate text-foreground">{preset.name}</span>
								<span className="text-muted-foreground opacity-0 transition group-hover:opacity-100">
									+ {te("popupAddDesign", "Add")}
								</span>
							</div>
						</button>
					))}
				</div>
				<p className="text-xs text-muted-foreground">
					{te(
						"popupsSaveHint",
						"To make your own, style a pop-up and press “Save this design” in its settings.",
					)}
				</p>
			</section>

			<section className="space-y-2">
				<h3 className="text-sm font-semibold text-foreground">
					{te("popupDefaultFor", "Default for new pop-ups")}
				</h3>
				<Select
					value={defaultId ?? "none"}
					onValueChange={(value) =>
						setDefaultPopupPreset(value === "none" ? null : value)
					}
				>
					<SelectTrigger
						className="h-9 w-full text-xs"
						aria-label={te("popupDefaultFor", "Default for new pop-ups")}
					>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="none">
							{te("popupDefaultPlainShort", "Plain text")}
						</SelectItem>
						{presets.map((preset) => (
							<SelectItem key={preset.id} value={preset.id}>
								{preset.name}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				<p className="text-xs text-muted-foreground">
					{te("popupDefaultHint", "Used when you press A or the Text button.")}
				</p>
			</section>

			<InVideoList
				title={te("popupsInVideo", "In this video")}
				empty={te("popupsNone", "No pop-ups yet. Pick a design above to add one.")}
				regions={popups}
				selectedId={selectedAnnotationId}
				iconFor={(region) =>
					region.type === "image" ? "🖼️" : region.style.icon?.trim() || "💬"
				}
				labelFor={(region) =>
					region.type === "image"
						? te("popupKindImage", "Image")
						: (region.content ?? "").split("\n")[0]?.trim() ||
							te("popupKindText", "Text")
				}
			/>
		</div>
	);
}

// ================================================================= Arrows tab

// Colour/thickness picked here apply to the next arrows you add (this session).
let arrowColor: string = ARROW_COLORS[0];
let arrowWidth = 5;

export function ArrowsPanel({ annotationRegions, selectedAnnotationId }: Props) {
	const te = useScopedT("editing");
	const [color, setColor] = useState(arrowColor);
	const [width, setWidth] = useState(arrowWidth);
	const arrows = annotationRegions.filter((region) => region.type === "figure").sort(byStart);
	const add = (rotation: number, curve?: number) =>
		requestAddPopup("figure", { figure: { rotation, curve, color, strokeWidth: width } });

	return (
		<div className="space-y-6">
			<p className="text-xs leading-relaxed text-muted-foreground">
				{te(
					"arrowsIntro",
					"Pick a colour and thickness, then tap a direction to add an arrow where the playhead is. Drag the round handle above an arrow to turn it.",
				)}
			</p>

			<section className="space-y-3">
				<h3 className="text-sm font-semibold text-foreground">
					{te("arrowStyle", "Style")}
				</h3>
				<div className="flex items-center gap-2">
					{ARROW_COLORS.map((swatch) => (
						<button
							key={swatch}
							type="button"
							aria-label={swatch}
							onClick={() => {
								arrowColor = swatch;
								setColor(swatch);
							}}
							className={cn(
								"size-7 rounded-full border border-foreground/20",
								color === swatch &&
									"ring-2 ring-[#2563EB] ring-offset-2 ring-offset-background",
							)}
							style={{ background: swatch }}
						/>
					))}
				</div>
				<div className="grid grid-cols-3 gap-2">
					{ARROW_WIDTHS.map((option) => (
						<button
							key={option.value}
							type="button"
							onClick={() => {
								arrowWidth = option.value;
								setWidth(option.value);
							}}
							className={cn(
								"h-9 rounded-xl border border-foreground/10 text-xs hover:bg-foreground/5",
								width === option.value && "border-[#2563EB] text-[#2563EB]",
							)}
						>
							{te(option.key, option.label)}
						</button>
					))}
				</div>
			</section>

			<section className="space-y-3">
				<h3 className="text-sm font-semibold text-foreground">
					{te("popupArrows", "Arrows")}
				</h3>
				<div className="grid grid-cols-4 gap-2">
					{ARROW_ANGLES.map((angle) => (
						<button
							key={angle}
							type="button"
							onClick={() => add(angle)}
							aria-label={`${te("popupAddArrow", "Add arrow")} ${angle}°`}
							className="flex h-12 items-center justify-center rounded-xl border border-foreground/10 hover:bg-foreground/5"
						>
							<ArrowGlyph rotation={angle} color={color} />
						</button>
					))}
				</div>
				<div className="grid grid-cols-2 gap-2">
					<button
						type="button"
						onClick={() => add(0, 0.6)}
						className="flex h-11 items-center justify-center gap-2 rounded-xl border border-foreground/10 text-xs hover:bg-foreground/5"
					>
						<ArrowGlyph rotation={0} curve={0.6} color={color} />
						{te("popupCurvedArrow", "Curved arrow")}
					</button>
					<button
						type="button"
						onClick={() => add(0, -0.6)}
						className="flex h-11 items-center justify-center gap-2 rounded-xl border border-foreground/10 text-xs hover:bg-foreground/5"
					>
						<ArrowGlyph rotation={0} curve={-0.6} color={color} />
						{te("arrowCurvedOther", "Curved (other way)")}
					</button>
				</div>
			</section>

			<InVideoList
				title={te("arrowsInVideo", "Arrows in this video")}
				empty={te("arrowsNone", "No arrows yet. Tap a direction above to add one.")}
				regions={arrows}
				selectedId={selectedAnnotationId}
				iconFor={() => "➜"}
				labelFor={(region) =>
					`${te("popupKindArrow", "Arrow")} · ${getArrowAngle(region.figureData)}°`
				}
			/>
		</div>
	);
}

// ================================================================= Sounds tab

export function SoundsPanel() {
	const te = useScopedT("editing");
	const soundsOn = usePopupSoundsEnabled();
	const [playing, setPlaying] = useState<string | null>(null);
	const previewRef = useRef<HTMLAudioElement | null>(null);
	// Preview a sound right here in the panel (doesn't touch the timeline).
	const preview = async (file: string) => {
		previewRef.current?.pause();
		try {
			const audio = new Audio(await getAssetPath(`sfx/${file}`));
			previewRef.current = audio;
			setPlaying(file);
			audio.onended = () => setPlaying((current) => (current === file ? null : current));
			await audio.play();
		} catch {
			setPlaying(null);
		}
	};
	useEffect(() => () => previewRef.current?.pause(), []);
	const groups: { id: SoundEffect["group"]; key: string; label: string }[] = [
		{ id: "motion", key: "soundGroupMotion", label: "Movement" },
		{ id: "ui", key: "soundGroupUi", label: "Clicks & UI" },
		{ id: "alerts", key: "soundGroupAlerts", label: "Alerts" },
		{ id: "fun", key: "soundGroupFun", label: "Fun" },
	];

	return (
		<div className="space-y-6">
			<p className="text-xs leading-relaxed text-muted-foreground">
				{te(
					"popupSoundsHint",
					"▶ to listen, + to add it where the playhead is. Sounds go on the audio track, where you can move them or change the volume.",
				)}
			</p>

			{groups.map((group) => (
				<section key={group.id} className="space-y-2">
					<h3 className="text-sm font-semibold text-foreground">
						{te(group.key, group.label)}
					</h3>
					<div className="grid grid-cols-2 gap-1.5">
						{SOUND_EFFECTS.filter((sound) => sound.group === group.id).map((sound) => (
							<div
								key={sound.file}
								className="flex items-center gap-1 rounded-xl border border-foreground/10 py-1 pl-2 pr-1"
							>
								<span className="text-sm" aria-hidden>
									{sound.emoji}
								</span>
								<span className="min-w-0 flex-1 truncate text-xs text-foreground">
									{sound.name}
								</span>
								<button
									type="button"
									onClick={() => void preview(sound.file)}
									aria-label={`${te("popupSoundPreview", "Preview")} ${sound.name}`}
									className={cn(
										"flex size-7 items-center justify-center rounded-lg text-[10px] hover:bg-foreground/10",
										playing === sound.file && "text-[#2563EB]",
									)}
								>
									▶
								</button>
								<button
									type="button"
									onClick={() => requestAddSound(sound.file)}
									aria-label={`${te("popupSoundAdd", "Add at playhead")} ${sound.name}`}
									className="flex size-7 items-center justify-center rounded-lg text-sm hover:bg-foreground/10"
								>
									+
								</button>
							</div>
						))}
					</div>
				</section>
			))}

			<label className="flex items-center justify-between gap-3 rounded-xl border border-foreground/10 px-3 py-2.5 text-xs text-foreground">
				{te("popupSoundsWithPopupsLong", "Play each design's sound when you add it")}
				<Switch checked={soundsOn} onCheckedChange={setPopupSoundsEnabled} />
			</label>
		</div>
	);
}
