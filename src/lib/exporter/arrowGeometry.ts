/**
 * Zoomy arrows at any angle, optionally curved.
 *
 * The classic arrows only point in 8 directions. When a user sets an angle
 * (FigureData.rotation, degrees clockwise, 0 = pointing right) or a curve
 * (FigureData.curve, -1..1), the arrow is drawn from this shared geometry
 * instead, both in the editor preview (SVG) and in the export (canvas).
 *
 * All coordinates are in a 100×100 box, like the classic arrow SVGs.
 */
import type { ArrowDirection, FigureData } from "@/components/video-editor/types";

/** The angle each classic direction points at (clockwise, 0 = right). */
export const DIRECTION_ANGLES: Record<ArrowDirection, number> = {
	right: 0,
	"down-right": 45,
	down: 90,
	"down-left": 135,
	left: 180,
	"up-left": 225,
	up: 270,
	"up-right": 315,
};

/** True when the arrow needs the custom geometry (angle or curve set). */
export function isCustomArrow(figure: FigureData | undefined): boolean {
	return !!figure && (figure.rotation !== undefined || !!figure.curve);
}

/** The angle the arrow points at, in degrees 0..359. */
export function getArrowAngle(figure: FigureData | undefined): number {
	if (!figure) return 0;
	const raw = figure.rotation ?? DIRECTION_ANGLES[figure.arrowDirection] ?? 0;
	return ((Math.round(raw) % 360) + 360) % 360;
}

type Point = { x: number; y: number };

export interface ArrowGeometry {
	start: Point;
	control: Point; // quadratic curve control point (equals the midpoint when straight)
	end: Point;
	headA: Point;
	headB: Point;
}

const HEAD_LENGTH = 21; // matches the classic arrows (15,15 offsets)
const HEAD_SPREAD = Math.PI / 4; // 45° each side

/** Arrow shape for a figure, in the 100×100 box. */
export function getArrowGeometry(figure: FigureData | undefined): ArrowGeometry {
	const angle = (getArrowAngle(figure) * Math.PI) / 180;
	const curve = Math.max(-1, Math.min(1, figure?.curve ?? 0));
	// Build a rightward arrow, bend it, then rotate it around the centre.
	const start = { x: 20, y: 50 };
	const end = { x: 80, y: 50 };
	const control = { x: 50, y: 50 - curve * 35 }; // positive curve bends "up" before rotating
	const rotate = (p: Point): Point => {
		const dx = p.x - 50;
		const dy = p.y - 50;
		return {
			x: 50 + dx * Math.cos(angle) - dy * Math.sin(angle),
			y: 50 + dx * Math.sin(angle) + dy * Math.cos(angle),
		};
	};
	// The arrowhead follows the curve's direction where it ends.
	const tangent = Math.atan2(end.y - control.y, end.x - control.x);
	const back = tangent + Math.PI;
	const headA = {
		x: end.x + HEAD_LENGTH * Math.cos(back - HEAD_SPREAD),
		y: end.y + HEAD_LENGTH * Math.sin(back - HEAD_SPREAD),
	};
	const headB = {
		x: end.x + HEAD_LENGTH * Math.cos(back + HEAD_SPREAD),
		y: end.y + HEAD_LENGTH * Math.sin(back + HEAD_SPREAD),
	};
	return {
		start: rotate(start),
		control: rotate(control),
		end: rotate(end),
		headA: rotate(headA),
		headB: rotate(headB),
	};
}

/** SVG path data for the preview. */
export function getArrowSvgPath(figure: FigureData | undefined): string {
	const g = getArrowGeometry(figure);
	const f = (n: number) => n.toFixed(2);
	return [
		`M ${f(g.start.x)} ${f(g.start.y)} Q ${f(g.control.x)} ${f(g.control.y)} ${f(g.end.x)} ${f(g.end.y)}`,
		`M ${f(g.end.x)} ${f(g.end.y)} L ${f(g.headA.x)} ${f(g.headA.y)}`,
		`M ${f(g.end.x)} ${f(g.end.y)} L ${f(g.headB.x)} ${f(g.headB.y)}`,
	].join(" ");
}

/** Trace the arrow onto a canvas path; `map` converts box coords to canvas px. */
export function traceArrowOnCanvas(
	ctx: CanvasRenderingContext2D,
	figure: FigureData | undefined,
	map: (p: Point) => Point,
) {
	const g = getArrowGeometry(figure);
	const s = map(g.start);
	const c = map(g.control);
	const e = map(g.end);
	const a = map(g.headA);
	const b = map(g.headB);
	ctx.moveTo(s.x, s.y);
	ctx.quadraticCurveTo(c.x, c.y, e.x, e.y);
	ctx.moveTo(e.x, e.y);
	ctx.lineTo(a.x, a.y);
	ctx.moveTo(e.x, e.y);
	ctx.lineTo(b.x, b.y);
}
