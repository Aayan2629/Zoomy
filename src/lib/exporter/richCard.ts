/**
 * Zoomy "rich" text pop-ups: an optional emoji/icon on the left, and an
 * optional title + subtitle layout (first line bold, the rest smaller).
 *
 * getRichCardMetrics() is shared with the editor preview so both use the
 * same sizes; renderRichCard() draws it on a canvas for export.
 */
import type { AnnotationRegion } from "@/components/video-editor/types";

/** Sizes in "1920px-wide" units; multiply by the scale factor. */
export function getRichCardMetrics(annotation: AnnotationRegion) {
	const fontSize = annotation.style.fontSize;
	const hasIcon = !!annotation.style.icon?.trim();
	return {
		padding: Math.max(8, fontSize * 0.45),
		iconSize: hasIcon ? fontSize * 1.5 : 0,
		iconGap: hasIcon ? fontSize * 0.45 : 0,
		titleSize: fontSize,
		subtitleSize: fontSize * 0.72,
		subtitleOpacity: 0.78,
		lineHeight: 1.3,
	};
}

/** Split the content into title + subtitle lines ("plain" = all lines are body text). */
export function splitTitle(annotation: AnnotationRegion): { title: string | null; body: string } {
	const content = annotation.content ?? "";
	if (annotation.style.cardLayout !== "title") return { title: null, body: content };
	const [first, ...rest] = content.split("\n");
	return { title: first ?? "", body: rest.join("\n") };
}

/** Word-wrap one paragraph with the font currently set on ctx. */
function wrapParagraph(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
	if (!text) return [""];
	const lines: string[] = [];
	let current = "";
	for (const word of text.split(/(\s+)/)) {
		if (ctx.measureText(current + word).width <= maxWidth || !current) {
			// A single word longer than the box: break it by characters.
			if (!current && ctx.measureText(word).width > maxWidth) {
				for (const ch of Array.from(word)) {
					if (current && ctx.measureText(current + ch).width > maxWidth) {
						lines.push(current);
						current = "";
					}
					current += ch;
				}
				continue;
			}
			current += word;
			continue;
		}
		lines.push(current.trimEnd());
		current = word.trimStart();
	}
	if (current) lines.push(current.trimEnd());
	return lines;
}

export function renderRichCard(
	ctx: CanvasRenderingContext2D,
	annotation: AnnotationRegion,
	x: number,
	y: number,
	width: number,
	height: number,
	scaleFactor: number,
) {
	const style = annotation.style;
	const m = getRichCardMetrics(annotation);
	const s = scaleFactor;
	const pad = m.padding * s;
	const iconSize = m.iconSize * s;
	const iconGap = m.iconGap * s;
	const textX0 = x + pad + iconSize + iconGap;
	const textWidth = Math.max(1, width - pad * 2 - iconSize - iconGap);
	const italic = style.fontStyle === "italic" ? "italic" : "normal";
	const bodyWeight = style.fontWeight === "bold" ? "bold" : "normal";

	// Build the rows (each with its own font) before drawing, to centre the block.
	type Row = { text: string; font: string; size: number; alpha: number };
	const rows: Row[] = [];
	const { title, body } = splitTitle(annotation);
	const titleFont = `${italic} bold ${m.titleSize * s}px ${style.fontFamily}`;
	const bodySize = (title !== null ? m.subtitleSize : m.titleSize) * s;
	const bodyFont = `${italic} ${title !== null ? "normal" : bodyWeight} ${bodySize}px ${style.fontFamily}`;
	if (title !== null) {
		ctx.font = titleFont;
		for (const line of wrapParagraph(ctx, title, textWidth))
			rows.push({ text: line, font: titleFont, size: m.titleSize * s, alpha: 1 });
	}
	if (body || title === null) {
		ctx.font = bodyFont;
		for (const para of body.split("\n"))
			for (const line of wrapParagraph(ctx, para, textWidth))
				rows.push({
					text: line,
					font: bodyFont,
					size: bodySize,
					alpha: title !== null ? m.subtitleOpacity : 1,
				});
	}

	const blockHeight = rows.reduce((sum, row) => sum + row.size * m.lineHeight, 0);

	ctx.save();
	ctx.textBaseline = "middle";

	// Icon, vertically centred in the card.
	if (iconSize > 0 && style.icon) {
		ctx.font = `${iconSize * 0.85}px "Apple Color Emoji", "Segoe UI Emoji", ${style.fontFamily}`;
		ctx.textAlign = "center";
		ctx.fillStyle = style.color;
		ctx.fillText(style.icon.trim(), x + pad + iconSize / 2, y + height / 2);
	}

	ctx.textAlign =
		style.textAlign === "center" ? "center" : style.textAlign === "right" ? "right" : "left";
	const anchorX =
		style.textAlign === "center"
			? textX0 + textWidth / 2
			: style.textAlign === "right"
				? textX0 + textWidth
				: textX0;
	let cursorY = y + Math.max(pad, (height - blockHeight) / 2);
	const baseAlpha = ctx.globalAlpha;
	for (const row of rows) {
		const rowHeight = row.size * m.lineHeight;
		ctx.font = row.font;
		ctx.fillStyle = style.color;
		ctx.globalAlpha = baseAlpha * row.alpha;
		ctx.fillText(row.text, anchorX, cursorY + rowHeight / 2);
		cursorY += rowHeight;
	}
	ctx.restore();
}

// ------------------------------------------------------------ Apple notification card

/** Default fonts for Apple cards: SF Pro on a Mac, close matches elsewhere. */
export const APPLE_FONT_STACK =
	'"SF Pro Text", "SF Pro Display", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Helvetica, Arial, sans-serif';

/** Sizes for the Apple layout, in "1920px-wide" units (multiply by scale). */
export function getAppleCardMetrics(annotation: AnnotationRegion) {
	const f = annotation.style.fontSize;
	return {
		padding: f * 0.7,
		tileSize: f * 1.9,
		tileRadius: f * 1.9 * 0.225,
		gap: f * 0.6,
		titleSize: f,
		timeSize: f * 0.78,
		bodySize: f * 0.95,
		lineHeight: 1.25,
		bodyOpacity: 0.88,
		timeOpacity: 0.5,
	};
}

/** Lighter/darker version of a hex colour, for the icon tile's gradient. */
export function shadeHex(hex: string, amount: number): string {
	const raw = hex.replace("#", "");
	const full = raw.length === 3 ? [...raw].map((c) => c + c).join("") : raw.slice(0, 6);
	if (!/^[0-9a-fA-F]{6}$/.test(full)) return hex;
	const mix = (i: number) => {
		const v = Number.parseInt(full.slice(i, i + 2), 16);
		const out = amount >= 0 ? v + (255 - v) * amount : v * (1 + amount);
		return Math.round(Math.max(0, Math.min(255, out)))
			.toString(16)
			.padStart(2, "0");
	};
	return `#${mix(0)}${mix(2)}${mix(4)}`;
}

/** Shorten `text` with an ellipsis so it fits in `maxWidth` (font already set). */
function fitOneLine(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
	if (ctx.measureText(text).width <= maxWidth) return text;
	const chars = Array.from(text);
	while (chars.length > 0 && ctx.measureText(`${chars.join("")}…`).width > maxWidth) chars.pop();
	return `${chars.join("")}…`;
}

export function renderAppleCard(
	ctx: CanvasRenderingContext2D,
	annotation: AnnotationRegion,
	x: number,
	y: number,
	width: number,
	height: number,
	scaleFactor: number,
) {
	const style = annotation.style;
	const m = getAppleCardMetrics(annotation);
	const s = scaleFactor;
	const pad = m.padding * s;
	const tile = m.tileSize * s;
	const gap = m.gap * s;
	const family = style.fontFamily || APPLE_FONT_STACK;
	const [titleText = "", ...bodyLines] = (annotation.content ?? "").split("\n");
	const textX = x + pad + tile + gap;
	const textWidth = Math.max(1, x + width - pad - textX);

	// Measure the text block so the card's content is vertically centred.
	const titleFont = `600 ${m.titleSize * s}px ${family}`;
	const timeFont = `400 ${m.timeSize * s}px ${family}`;
	const bodyFont = `400 ${m.bodySize * s}px ${family}`;
	ctx.save();
	ctx.font = bodyFont;
	const body: string[] = [];
	for (const para of bodyLines) body.push(...wrapParagraph(ctx, para, textWidth));
	const titleH = m.titleSize * s * m.lineHeight;
	const bodyH = body.length * m.bodySize * s * m.lineHeight;
	const blockH = titleH + bodyH;
	const top = y + Math.max(pad, (height - Math.max(blockH, tile)) / 2);
	const blockTop = top + Math.max(0, (Math.max(blockH, tile) - blockH) / 2);

	// Icon tile: rounded square with a soft vertical gradient, emoji or letter inside.
	const tileX = x + pad;
	const tileY = top + Math.max(0, (Math.max(blockH, tile) - tile) / 2);
	const tileColor = style.iconTileColor || "#0A84FF";
	const grad = ctx.createLinearGradient(0, tileY, 0, tileY + tile);
	grad.addColorStop(0, shadeHex(tileColor, 0.18));
	grad.addColorStop(1, shadeHex(tileColor, -0.08));
	ctx.fillStyle = grad;
	ctx.beginPath();
	const r = m.tileRadius * s;
	ctx.roundRect(tileX, tileY, tile, tile, r);
	ctx.fill();
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	const glyph = style.icon?.trim() || Array.from(titleText.trim())[0]?.toUpperCase() || "•";
	ctx.font = style.icon?.trim()
		? `${tile * 0.58}px "Apple Color Emoji", "Segoe UI Emoji", ${family}`
		: `700 ${tile * 0.5}px ${family}`;
	ctx.fillStyle = "#FFFFFF";
	ctx.fillText(glyph, tileX + tile / 2, tileY + tile / 2 + tile * 0.02);

	// Header: title on the left, small time label on the right.
	const time = style.timeLabel ?? "now";
	ctx.textBaseline = "middle";
	ctx.font = timeFont;
	const timeW = time ? ctx.measureText(time).width : 0;
	const baseAlpha = ctx.globalAlpha;
	if (time) {
		ctx.textAlign = "right";
		ctx.fillStyle = style.color;
		ctx.globalAlpha = baseAlpha * m.timeOpacity;
		ctx.fillText(time, x + width - pad, blockTop + titleH / 2);
		ctx.globalAlpha = baseAlpha;
	}
	ctx.textAlign = "left";
	ctx.font = titleFont;
	ctx.fillStyle = style.color;
	ctx.fillText(
		fitOneLine(ctx, titleText, textWidth - (time ? timeW + gap * 0.6 : 0)),
		textX,
		blockTop + titleH / 2,
	);

	// Body lines.
	ctx.font = bodyFont;
	ctx.globalAlpha = baseAlpha * m.bodyOpacity;
	let lineY = blockTop + titleH;
	for (const line of body) {
		const h = m.bodySize * s * m.lineHeight;
		ctx.fillText(line, textX, lineY + h / 2);
		lineY += h;
	}
	ctx.restore();
}

// ------------------------------------------------------------ Zoomy soft "label" card

/** Monospace stack for the small label ("FORM", "STEP 1"). */
export const LABEL_FONT_STACK = '"SF Mono", Menlo, Consolas, "Courier New", monospace';

/**
 * Sizes for the label card, in "1920px-wide" units (multiply by scale).
 * The title is style.fontSize; everything else is a fraction of it, so the
 * whole card grows and shrinks together when you change the font size.
 */
export function getLabelCardMetrics(annotation: AnnotationRegion) {
	const f = annotation.style.fontSize;
	const showTile = !annotation.style.hideIconTile;
	return {
		padding: f * 0.95,
		tileSize: showTile ? f * 1.35 : 0,
		tileRadius: f * 1.35 * 0.3,
		tileGap: showTile ? f * 0.5 : 0,
		labelSize: f * 0.46,
		labelSpacing: 0.18, // letter spacing, in em
		labelOpacity: 0.5,
		headerGap: f * 0.6, // space between the label row and the title
		titleSize: f,
		noteSize: f * 0.6,
		noteOpacity: 0.6,
		lineHeight: 1.25,
	};
}

/**
 * Split a label card's text: line 1 = small label, line 2 = big title,
 * anything after = a short note. One line only = just a title.
 */
export function splitLabelCard(content: string | undefined) {
	const lines = (content ?? "").split("\n");
	if (lines.length === 1) return { label: "", title: lines[0] ?? "", note: "" };
	const [label = "", title = "", ...rest] = lines;
	return { label, title, note: rest.join("\n") };
}

export function renderLabelCard(
	ctx: CanvasRenderingContext2D,
	annotation: AnnotationRegion,
	x: number,
	y: number,
	width: number,
	height: number,
	scaleFactor: number,
) {
	const style = annotation.style;
	const m = getLabelCardMetrics(annotation);
	const s = scaleFactor;
	const pad = m.padding * s;
	const family = style.fontFamily || APPLE_FONT_STACK;
	const { label, title, note } = splitLabelCard(annotation.content);
	const innerW = Math.max(1, width - pad * 2);
	const titleWeight = style.fontWeight === "bold" ? 600 : 500;

	ctx.save();
	// Wrap the title and note first so we know how tall the block is.
	ctx.font = `${titleWeight} ${m.titleSize * s}px ${family}`;
	const titleLines = title ? wrapParagraph(ctx, title, innerW) : [];
	ctx.font = `400 ${m.noteSize * s}px ${family}`;
	const noteLines: string[] = [];
	for (const para of note ? note.split("\n") : [])
		noteLines.push(...wrapParagraph(ctx, para, innerW));

	const header =
		label || m.tileSize > 0 ? Math.max(m.tileSize, m.labelSize * m.lineHeight) * s : 0;
	const headerGap = header > 0 && (titleLines.length || noteLines.length) ? m.headerGap * s : 0;
	const titleH = titleLines.length * m.titleSize * s * m.lineHeight;
	const noteGap = noteLines.length ? m.noteSize * s * 0.5 : 0;
	const noteH = noteLines.length * m.noteSize * s * m.lineHeight;
	const blockH = header + headerGap + titleH + noteGap + noteH;
	let cursorY = y + Math.max(pad, (height - blockH) / 2);
	const baseAlpha = ctx.globalAlpha;
	ctx.textBaseline = "middle";
	ctx.textAlign = "left";

	// Header row: icon tile (ring or emoji) + letter-spaced label.
	if (header > 0) {
		let labelX = x + pad;
		if (m.tileSize > 0) {
			const tile = m.tileSize * s;
			const tileY = cursorY + (header - tile) / 2;
			const accent = style.iconTileColor || "#6B5BD6";
			ctx.fillStyle = "rgba(0,0,0,0.045)";
			ctx.beginPath();
			ctx.roundRect(x + pad, tileY, tile, tile, m.tileRadius * s);
			ctx.fill();
			const cx = x + pad + tile / 2;
			const cy = tileY + tile / 2;
			if (style.icon?.trim()) {
				ctx.textAlign = "center";
				ctx.font = `${tile * 0.55}px "Apple Color Emoji", "Segoe UI Emoji", ${family}`;
				ctx.fillStyle = style.color;
				ctx.fillText(style.icon.trim(), cx, cy + tile * 0.02);
				ctx.textAlign = "left";
			} else {
				// A small coloured ring, like a status dot.
				ctx.strokeStyle = accent;
				ctx.lineWidth = tile * 0.085;
				ctx.beginPath();
				ctx.arc(cx, cy, tile * 0.2, 0, Math.PI * 2);
				ctx.stroke();
			}
			labelX += tile + m.tileGap * s;
		}
		if (label) {
			ctx.font = `500 ${m.labelSize * s}px ${LABEL_FONT_STACK}`;
			// letterSpacing is supported by Chromium canvases (Electron).
			(ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing =
				`${m.labelSize * s * m.labelSpacing}px`;
			ctx.fillStyle = style.color;
			ctx.globalAlpha = baseAlpha * m.labelOpacity;
			ctx.fillText(
				fitOneLine(ctx, label.toUpperCase(), x + width - pad - labelX),
				labelX,
				cursorY + header / 2,
			);
			(ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = "0px";
			ctx.globalAlpha = baseAlpha;
		}
		cursorY += header + headerGap;
	}

	// Big title.
	ctx.font = `${titleWeight} ${m.titleSize * s}px ${family}`;
	ctx.fillStyle = style.color;
	for (const line of titleLines) {
		const h = m.titleSize * s * m.lineHeight;
		ctx.fillText(line, x + pad, cursorY + h / 2);
		cursorY += h;
	}

	// Short note under it, lighter.
	cursorY += noteGap;
	ctx.font = `400 ${m.noteSize * s}px ${family}`;
	ctx.globalAlpha = baseAlpha * m.noteOpacity;
	for (const line of noteLines) {
		const h = m.noteSize * s * m.lineHeight;
		ctx.fillText(line, x + pad, cursorY + h / 2);
		cursorY += h;
	}
	ctx.restore();
}
