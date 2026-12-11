/**
 * Zoomy "Pop-up design" settings: saved designs, liquid glass controls,
 * icon/title card layout, in/out animation and "stay fixed while zooming".
 *
 * Everything here only edits fields on annotation.style (see types.ts), so
 * undo/redo, saving and loading projects all work with no extra wiring.
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ColorControl } from "@/components/ui/color-picker";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type {
	AnnotationRegion,
	PopupAnimation,
	PopupAnimationFrom,
} from "@/components/video-editor/types";
import { useScopedT } from "@/contexts/I18nContext";
import { GLASS_BLUR_PX, GLASS_ENTER_MS, getEffectiveAnimation } from "@/lib/exporter/glassCard";
import {
	applyPopupPreset,
	deletePopupPreset,
	savePopupPreset,
	setDefaultPopupPreset,
	usePopupPresets,
} from "@/lib/popupPresets";
import { cn } from "@/lib/utils";

type Props = {
	annotation: AnnotationRegion;
	onStyleChange: (style: Partial<AnnotationRegion["style"]>) => void;
	onSizeChange?: (size: { width: number; height: number }) => void;
	colorPalette: string[];
};

const QUICK_ICONS = ["🔔", "💡", "✅", "⚠️", "🔥", "👉", "⭐", "🚀", "💬", "📌"];

/** A labelled slider row: "Blur ........ 26". */
function SliderRow({
	label,
	value,
	min,
	max,
	step = 1,
	format = (v: number) => String(Math.round(v)),
	onChange,
}: {
	label: string;
	value: number;
	min: number;
	max: number;
	step?: number;
	format?: (value: number) => string;
	onChange: (value: number) => void;
}) {
	return (
		<div className="space-y-2">
			<div className="flex items-center justify-between text-xs">
				<span className="font-medium text-foreground">{label}</span>
				<span className="tabular-nums text-muted-foreground">{format(value)}</span>
			</div>
			<Slider
				aria-label={label}
				value={[value]}
				min={min}
				max={max}
				step={step}
				onValueChange={([next]) => onChange(next)}
				className="w-full"
			/>
		</div>
	);
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
	return (
		<div className="space-y-3 border-t border-foreground/10 pt-4">
			<div className="text-sm font-semibold text-foreground">{title}</div>
			{children}
		</div>
	);
}

export function PopupDesignSettings({
	annotation,
	onStyleChange,
	onSizeChange,
	colorPalette,
}: Props) {
	const te = useScopedT("editing");
	const { presets, defaultId } = usePopupPresets();
	const [saving, setSaving] = useState(false);
	const [newName, setNewName] = useState("");
	const style = annotation.style;
	const isText = annotation.type === "text";
	const percent = (v: number) => `${Math.round(v * 100)}%`;
	const animation = getEffectiveAnimation(annotation);

	return (
		<div className="space-y-4">
			{/* ---------------- Saved designs ---------------- */}
			{isText && (
				<Section title={te("popupDesigns", "Designs")}>
					<div className="flex flex-wrap gap-1.5">
						{presets.map((preset) => (
							<div key={preset.id} className="group relative">
								<button
									type="button"
									onClick={() => {
										onStyleChange(applyPopupPreset(style, preset));
										if (preset.size) onSizeChange?.(preset.size);
									}}
									className={cn(
										"rounded-full border border-foreground/15 px-2.5 py-1 text-xs hover:bg-foreground/10",
										defaultId === preset.id &&
											"border-[#2563EB] text-[#2563EB]",
									)}
									title={
										defaultId === preset.id
											? te("popupDefaultBadge", "Default for new pop-ups")
											: undefined
									}
								>
									{preset.style.icon ? `${preset.style.icon} ` : ""}
									{preset.name}
									{defaultId === preset.id ? " ★" : ""}
								</button>
								{!preset.builtIn && (
									<button
										type="button"
										aria-label={te("popupDeleteDesign", "Delete design")}
										onClick={() => deletePopupPreset(preset.id)}
										className="absolute -right-1 -top-1 hidden size-4 items-center justify-center rounded-full bg-foreground/70 text-[10px] text-background group-hover:flex"
									>
										×
									</button>
								)}
							</div>
						))}
					</div>

					{saving ? (
						<form
							className="flex gap-2"
							onSubmit={(event) => {
								event.preventDefault();
								savePopupPreset(newName, style, annotation.size);
								setNewName("");
								setSaving(false);
							}}
						>
							<Input
								autoFocus
								value={newName}
								onChange={(event) => setNewName(event.target.value)}
								placeholder={te("popupDesignName", "Design name")}
								className="h-8 flex-1 text-xs"
								onKeyDown={(event) => {
									event.stopPropagation();
									if (event.key === "Escape") setSaving(false);
								}}
							/>
							<Button type="submit" size="sm">
								{te("popupSave", "Save")}
							</Button>
						</form>
					) : (
						<div className="flex gap-2">
							<Button
								variant="secondary"
								size="sm"
								className="flex-1"
								onClick={() => setSaving(true)}
							>
								{te("popupSaveDesign", "Save this design")}
							</Button>
							<Select
								value={defaultId ?? "none"}
								onValueChange={(value) =>
									setDefaultPopupPreset(value === "none" ? null : value)
								}
							>
								<SelectTrigger
									className="h-8 flex-1 text-xs"
									aria-label={te("popupDefaultFor", "Default for new pop-ups")}
								>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="none">
										{te("popupDefaultPlain", "New pop-ups: plain")}
									</SelectItem>
									{presets.map((preset) => (
										<SelectItem key={preset.id} value={preset.id}>
											{te("popupDefaultUse", "New pop-ups: ")}
											{preset.name}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
					)}
				</Section>
			)}

			{/* ---------------- Liquid glass ---------------- */}
			{isText && (
				<Section title={te("liquidGlass", "Liquid glass card")}>
					<ToggleGroup
						type="single"
						value={style.glass ?? "off"}
						size="sm"
						className="w-full justify-start"
					>
						{(["off", "light", "dark"] as const).map((option) => (
							<ToggleGroupItem
								key={option}
								value={option}
								className="h-8 flex-1 px-2 text-xs"
								onClick={() => {
									if (option === "off") {
										onStyleChange({ glass: undefined });
										return;
									}
									// Pick a readable text colour if the user hasn't chosen their own.
									const color = style.color.toUpperCase();
									const isDefaultColor =
										color === "#000000" || color === "#FFFFFF";
									onStyleChange({
										glass: option,
										glassTintColor: undefined,
										...(isDefaultColor
											? { color: option === "dark" ? "#FFFFFF" : "#000000" }
											: {}),
									});
								}}
							>
								{option === "off"
									? te("glassOff", "Off")
									: option === "light"
										? te("glassLight", "Light")
										: te("glassDark", "Dark")}
							</ToggleGroupItem>
						))}
					</ToggleGroup>

					{style.glass && (
						<div className="space-y-4">
							<div>
								<div className="mb-2 text-xs font-medium text-foreground">
									{te("glassTint", "Tint colour")}
								</div>
								<ColorControl
									value={
										style.glassTintColor ??
										(style.glass === "dark" ? "#141418" : "#FFFFFF")
									}
									label={te("glassTint", "Tint colour")}
									onChange={(color) => onStyleChange({ glassTintColor: color })}
									colors={colorPalette}
									compact
								/>
							</div>
							<SliderRow
								label={te("glassBlur", "Blur")}
								value={style.glassBlur ?? GLASS_BLUR_PX}
								min={0}
								max={60}
								onChange={(v) => onStyleChange({ glassBlur: v })}
							/>
							<SliderRow
								label={te("glassOpacity", "Tint strength")}
								value={style.glassOpacity ?? (style.glass === "dark" ? 0.5 : 0.3)}
								min={0}
								max={1}
								step={0.01}
								format={percent}
								onChange={(v) => onStyleChange({ glassOpacity: v })}
							/>
							<SliderRow
								label={te("glassRadius", "Roundness")}
								value={style.glassRadius ?? Math.max(22, style.borderRadius)}
								min={0}
								max={80}
								onChange={(v) => onStyleChange({ glassRadius: v })}
							/>
							<SliderRow
								label={te("glassRim", "Edge glow")}
								value={style.glassRim ?? 0.8}
								min={0}
								max={1}
								step={0.01}
								format={percent}
								onChange={(v) => onStyleChange({ glassRim: v })}
							/>
							<SliderRow
								label={te("glassShadow", "Shadow")}
								value={style.glassShadow ?? 0.6}
								min={0}
								max={1}
								step={0.01}
								format={percent}
								onChange={(v) => onStyleChange({ glassShadow: v })}
							/>
							{/* Zoomy soft shadow: pick a colour for a big, soft, tinted shadow. */}
							<div>
								<div className="mb-2 flex items-center justify-between text-xs">
									<span className="font-medium text-foreground">
										{te("glassShadowColor", "Soft shadow colour")}
									</span>
									{style.glassShadowColor && (
										<button
											type="button"
											className="text-muted-foreground hover:text-foreground"
											onClick={() =>
												onStyleChange({ glassShadowColor: undefined })
											}
										>
											{te("glassShadowPlain", "Use plain shadow")}
										</button>
									)}
								</div>
								<ColorControl
									value={style.glassShadowColor ?? "#3C3278"}
									label={te("glassShadowColor", "Soft shadow colour")}
									onChange={(color) => onStyleChange({ glassShadowColor: color })}
									colors={[
										"#3C3278",
										"#000000",
										"#1E3A8A",
										"#0F766E",
										"#9D174D",
										"#B45309",
										"#6B7280",
									]}
									compact
								/>
							</div>
						</div>
					)}
				</Section>
			)}

			{/* ---------------- Card layout ---------------- */}
			{isText && (
				<Section title={te("popupCard", "Card layout")}>
					<ToggleGroup
						type="single"
						value={style.cardLayout ?? "plain"}
						size="sm"
						className="w-full justify-start"
					>
						<ToggleGroupItem
							value="plain"
							className="h-8 flex-1 px-2 text-xs"
							onClick={() => onStyleChange({ cardLayout: undefined })}
						>
							{te("popupLayoutPlain", "Plain text")}
						</ToggleGroupItem>
						<ToggleGroupItem
							value="title"
							className="h-8 flex-1 px-2 text-xs"
							onClick={() => onStyleChange({ cardLayout: "title" })}
						>
							{te("popupLayoutTitle", "Title + subtitle")}
						</ToggleGroupItem>
						<ToggleGroupItem
							value="apple"
							className="h-8 flex-1 px-2 text-xs"
							onClick={() =>
								onStyleChange({ cardLayout: "apple", textAlign: "left" })
							}
						>
							{te("popupLayoutApple", "Apple")}
						</ToggleGroupItem>
						<ToggleGroupItem
							value="label"
							className="h-8 flex-1 px-2 text-xs"
							onClick={() =>
								onStyleChange({ cardLayout: "label", textAlign: "left" })
							}
						>
							{te("popupLayoutLabel", "Label card")}
						</ToggleGroupItem>
					</ToggleGroup>
					{style.cardLayout === "label" && (
						<div className="space-y-3">
							<p className="text-xs text-muted-foreground">
								{te(
									"popupLayoutLabelHint",
									"Line 1 is the small label, line 2 the big title, more lines a short note. One line = just a title.",
								)}
							</p>
							<label className="flex items-center justify-between gap-3 text-xs text-foreground">
								<span>{te("popupShowTile", "Show icon")}</span>
								<Switch
									checked={!style.hideIconTile}
									onCheckedChange={(checked) =>
										onStyleChange({ hideIconTile: checked ? undefined : true })
									}
									aria-label={te("popupShowTile", "Show icon")}
								/>
							</label>
							{!style.hideIconTile && !style.icon && (
								<div>
									<div className="mb-2 text-xs font-medium text-foreground">
										{te("popupRingColor", "Ring colour")}
									</div>
									<ColorControl
										value={style.iconTileColor ?? "#6B5BD6"}
										label={te("popupRingColor", "Ring colour")}
										onChange={(color) =>
											onStyleChange({ iconTileColor: color })
										}
										colors={[
											"#6B5BD6",
											"#0A84FF",
											"#34C759",
											"#FF9500",
											"#FF2D55",
											"#16161D",
										]}
										compact
									/>
								</div>
							)}
						</div>
					)}
					{style.cardLayout === "apple" && (
						<div className="space-y-3">
							<p className="text-xs text-muted-foreground">
								{te(
									"popupLayoutAppleHint",
									"First line is the title, the rest is the message. The icon sits on a coloured tile like an app icon.",
								)}
							</p>
							<div className="grid grid-cols-2 gap-2">
								<div>
									<div className="mb-2 text-xs font-medium text-foreground">
										{te("popupTimeLabel", "Time label")}
									</div>
									<Input
										value={style.timeLabel ?? "now"}
										onChange={(event) =>
											onStyleChange({
												timeLabel: event.target.value.slice(0, 16),
											})
										}
										onKeyDown={(event) => event.stopPropagation()}
										aria-label={te("popupTimeLabel", "Time label")}
										className="h-8 text-xs"
									/>
								</div>
								<div>
									<div className="mb-2 text-xs font-medium text-foreground">
										{te("popupTileColor", "Icon tile")}
									</div>
									<ColorControl
										value={style.iconTileColor ?? "#0A84FF"}
										label={te("popupTileColor", "Icon tile")}
										onChange={(color) =>
											onStyleChange({ iconTileColor: color })
										}
										colors={[
											"#0A84FF",
											"#34C759",
											"#FF3B30",
											"#FF9500",
											"#FFCC00",
											"#AF52DE",
											"#FF2D55",
											"#5AC8FA",
											"#8E8E93",
											"#1C1C1E",
										]}
										compact
									/>
								</div>
							</div>
						</div>
					)}
					{style.cardLayout === "title" && (
						<p className="text-xs text-muted-foreground">
							{te(
								"popupLayoutTitleHint",
								"The first line is the title. Put the subtitle on the next lines.",
							)}
						</p>
					)}
					<div>
						<div className="mb-2 text-xs font-medium text-foreground">
							{te("popupIcon", "Icon")}
						</div>
						<div className="flex flex-wrap items-center gap-1">
							<button
								type="button"
								onClick={() => onStyleChange({ icon: undefined })}
								className={cn(
									"h-8 rounded-md border border-foreground/15 px-2 text-xs",
									!style.icon && "bg-foreground/10",
								)}
							>
								{te("popupIconNone", "None")}
							</button>
							{QUICK_ICONS.map((icon) => (
								<button
									key={icon}
									type="button"
									aria-label={icon}
									onClick={() => onStyleChange({ icon })}
									className={cn(
										"size-8 rounded-md border border-foreground/15 text-base",
										style.icon === icon && "bg-foreground/10",
									)}
								>
									{icon}
								</button>
							))}
							<Input
								value={
									style.icon && !QUICK_ICONS.includes(style.icon)
										? style.icon
										: ""
								}
								onChange={(event) =>
									onStyleChange({
										icon:
											Array.from(event.target.value).slice(0, 4).join("") ||
											undefined,
									})
								}
								onKeyDown={(event) => event.stopPropagation()}
								placeholder={te("popupIconCustom", "Any emoji")}
								aria-label={te("popupIconCustom", "Any emoji")}
								className="h-8 w-24 text-xs"
							/>
						</div>
					</div>
				</Section>
			)}

			{/* ---------------- Animation (text, images and arrows) ---------------- */}
			{annotation.type !== "blur" && (
				<Section title={te("popupAnimation", "Animation")}>
					<div className="grid grid-cols-2 gap-2">
						<Select
							value={animation}
							onValueChange={(value) =>
								onStyleChange({ animation: value as PopupAnimation })
							}
						>
							<SelectTrigger
								className="h-8 text-xs"
								aria-label={te("popupAnimation", "Animation")}
							>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="none">{te("animNone", "None")}</SelectItem>
								<SelectItem value="slide">{te("animSlide", "Slide")}</SelectItem>
								<SelectItem value="fade">{te("animFade", "Fade")}</SelectItem>
								<SelectItem value="pop">{te("animPop", "Pop")}</SelectItem>
								<SelectItem value="scale">{te("animScale", "Grow")}</SelectItem>
								<SelectItem value="bounce">{te("animBounce", "Bounce")}</SelectItem>
								<SelectItem value="spring">
									{te("animSpring", "Apple spring")}
								</SelectItem>
								<SelectItem value="spin">{te("animSpin", "Spin pop")}</SelectItem>
								<SelectItem value="elastic">
									{te("animElastic", "Elastic pop")}
								</SelectItem>
							</SelectContent>
						</Select>
						<Select
							value={style.animationFrom ?? "auto"}
							disabled={
								animation !== "slide" &&
								animation !== "bounce" &&
								animation !== "spring" &&
								animation !== "spin"
							}
							onValueChange={(value) =>
								onStyleChange({ animationFrom: value as PopupAnimationFrom })
							}
						>
							<SelectTrigger
								className="h-8 text-xs"
								aria-label={te("animFrom", "Comes from")}
							>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="auto">
									{te("animFromAuto", "Nearest side")}
								</SelectItem>
								<SelectItem value="left">
									{te("animFromLeft", "From left")}
								</SelectItem>
								<SelectItem value="right">
									{te("animFromRight", "From right")}
								</SelectItem>
								<SelectItem value="top">{te("animFromTop", "From top")}</SelectItem>
								<SelectItem value="bottom">
									{te("animFromBottom", "From bottom")}
								</SelectItem>
							</SelectContent>
						</Select>
					</div>
					{animation !== "none" && (
						<SliderRow
							label={te("animSpeed", "Speed")}
							value={style.animationMs ?? GLASS_ENTER_MS}
							min={150}
							max={1500}
							step={10}
							format={(v) => `${(v / 1000).toFixed(2)}s`}
							onChange={(v) => onStyleChange({ animationMs: v })}
						/>
					)}
					{animation === "elastic" && (
						<SliderRow
							label={te("animBounceAmount", "Bounce")}
							value={style.animationBounce ?? 0.55}
							min={0}
							max={1}
							step={0.01}
							format={percent}
							onChange={(v) => onStyleChange({ animationBounce: v })}
						/>
					)}
				</Section>
			)}

			{/* ---------------- Tilt (text and images; arrows have their own Angle) ---------------- */}
			{(annotation.type === "text" || annotation.type === "image") && (
				<Section title={te("popupTilt", "Tilt")}>
					<div className="flex items-center gap-2">
						<div className="flex-1">
							<SliderRow
								label={te("popupTiltAngle", "Angle")}
								value={style.rotation ?? 0}
								min={-180}
								max={180}
								format={(v) => `${Math.round(v)}°`}
								onChange={(v) =>
									onStyleChange({ rotation: v === 0 ? undefined : v })
								}
							/>
						</div>
						<Button
							variant="secondary"
							size="sm"
							className="mt-5"
							disabled={!style.rotation}
							onClick={() => onStyleChange({ rotation: undefined })}
						>
							{te("popupTiltReset", "Straighten")}
						</Button>
					</div>
					<p className="text-xs text-muted-foreground">
						{te(
							"popupTiltHint",
							"Or drag the round handle above the pop-up. Hold Shift for 15° steps.",
						)}
					</p>
				</Section>
			)}

			{/* ---------------- Pin ---------------- */}
			{annotation.type !== "blur" && (
				<Section title={te("popupPosition", "While zooming")}>
					<label className="flex items-center justify-between gap-3 text-xs text-foreground">
						<span>
							{te(
								"popupPinToFrame",
								"Stay fixed on screen (don't move with the zoom)",
							)}
						</span>
						<Switch
							checked={!!style.pinToFrame}
							onCheckedChange={(checked) =>
								onStyleChange({ pinToFrame: checked || undefined })
							}
							aria-label={te("popupPinToFrame", "Stay fixed on screen")}
						/>
					</label>
				</Section>
			)}
		</div>
	);
}
