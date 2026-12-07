import { type RefObject, useState } from "react";
import { Button } from "@/components/ui/button";
import { CaretUpIcon } from "@/components/ui/icons";
import { useScopedT } from "@/contexts/I18nContext";
import type { useVideoEditorAudio } from "../audio/useVideoEditorAudio";
import { retimeCaptionFragment } from "../captionTimeline";
import type { useAnnotationRegionCommands } from "../hooks/useAnnotationRegionCommands";
import type { useAudioRegionCommands } from "../hooks/useAudioRegionCommands";
import type { useCaptionCommands } from "../hooks/useCaptionCommands";
import type { useClipRegionCommands } from "../hooks/useClipRegionCommands";
import type { useEditorPlaybackControls } from "../hooks/useEditorPlaybackControls";
import type { useTimelineProjection } from "../hooks/useTimelineProjection";
import type { useZoomRegionCommands } from "../hooks/useZoomRegionCommands";
import type { useTimelineState } from "../state/useTimelineState";
import type { ZoomPresentationOptions } from "../timeline/core/zoomPresentation";
import TimelineEditor, { type TimelineEditorHandle } from "../timeline/TimelineEditor";
import type { VideoPlaybackRef } from "../VideoPlayback";

type Props = {
	zoomPresentationOptions?: ZoomPresentationOptions;
	panelRef?: RefObject<HTMLDivElement | null>;
	timelineRef: RefObject<TimelineEditorHandle | null>;
	onTimelineZoomPositionChange: (position: number | null) => void;
	getAnnotationPlacement?: VideoPlaybackRef["getAnnotationPlacement"];
	timeline: ReturnType<typeof useTimelineState>;
	projection: ReturnType<typeof useTimelineProjection>;
	playback: ReturnType<typeof useEditorPlaybackControls>;
	audio: ReturnType<typeof useVideoEditorAudio>;
	zoomCommands: ReturnType<typeof useZoomRegionCommands>;
	clipCommands: ReturnType<typeof useClipRegionCommands>;
	audioCommands: ReturnType<typeof useAudioRegionCommands>;
	captionCommands: ReturnType<typeof useCaptionCommands>;
	annotationCommands: ReturnType<typeof useAnnotationRegionCommands>;
	videoPath: string | null;
	videoSourcePath: string | null;
	cursorTelemetrySourcePath: string | null;
	normalizedCursorTelemetry: ReturnType<typeof useTimelineState>["cursorTelemetry"];
	currentTime: number;
	handleSelectAnnotation: (id: string | null) => void;
	onDuplicateSelectedRegion: () => void;
	onCopySelectedRegion: () => boolean;
	onPasteCopiedRegion: () => boolean;
};

const EXPANDABLE_TRACK_THRESHOLD = 3;

/** Zoomy timeline resizing limits (px) and where the chosen height is saved. */
const MIN_TIMELINE_HEIGHT = 140;
const MIN_PREVIEW_HEIGHT = 220;
const TIMELINE_HEIGHT_KEY = "zoomy.timelineHeight.v1";

export function EditorTimelinePanel(props: Props) {
	const t = useScopedT("editor");
	const [expandRequested, setExpandRequested] = useState(false);
	const [trackCount, setTrackCount] = useState(0);
	const canExpand = trackCount > EXPANDABLE_TRACK_THRESHOLD;
	const expanded = canExpand && expandRequested;

	// Zoomy: drag the bar on top of the timeline up/down to resize it.
	// The height is remembered on this computer; double-click the bar to reset.
	const [customHeight, setCustomHeight] = useState<number | null>(() => {
		try {
			const saved = Number(globalThis.localStorage?.getItem(TIMELINE_HEIGHT_KEY));
			return Number.isFinite(saved) && saved > 0 ? saved : null;
		} catch {
			return null;
		}
	});
	const [resizing, setResizing] = useState(false);
	const saveHeight = (height: number | null) => {
		setCustomHeight(height);
		try {
			if (height === null) globalThis.localStorage?.removeItem(TIMELINE_HEIGHT_KEY);
			else globalThis.localStorage?.setItem(TIMELINE_HEIGHT_KEY, String(Math.round(height)));
		} catch {
			// Not remembered, but still applies now.
		}
	};
	const startResize = (event: React.PointerEvent<HTMLDivElement>) => {
		const panel = props.panelRef?.current;
		const container = panel?.parentElement;
		if (!panel || !container) return;
		event.preventDefault();
		const handle = event.currentTarget;
		handle.setPointerCapture(event.pointerId);
		const startY = event.clientY;
		const startHeight = panel.getBoundingClientRect().height;
		// Always leave room for the video preview above.
		const maxHeight = Math.max(
			MIN_TIMELINE_HEIGHT,
			container.clientHeight - MIN_PREVIEW_HEIGHT,
		);
		let latest = startHeight;
		setResizing(true);
		const onMove = (move: PointerEvent) => {
			latest = Math.min(
				maxHeight,
				Math.max(MIN_TIMELINE_HEIGHT, startHeight + (startY - move.clientY)),
			);
			setCustomHeight(latest);
		};
		const onUp = () => {
			handle.removeEventListener("pointermove", onMove);
			handle.removeEventListener("pointerup", onUp);
			handle.removeEventListener("pointercancel", onUp);
			setResizing(false);
			saveHeight(latest);
		};
		handle.addEventListener("pointermove", onMove);
		handle.addEventListener("pointerup", onUp);
		handle.addEventListener("pointercancel", onUp);
	};
	const toggleLabel = expanded
		? t("timeline.collapse", "Collapse Timeline")
		: t("timeline.expand", "Expand Timeline");
	const {
		timelineRef,
		timeline,
		projection,
		playback,
		audio,
		zoomCommands,
		clipCommands,
		audioCommands,
		captionCommands,
		annotationCommands,
		videoPath,
		videoSourcePath,
		cursorTelemetrySourcePath,
		normalizedCursorTelemetry,
		currentTime,
		handleSelectAnnotation,
	} = props;

	return (
		<div
			ref={props.panelRef}
			tabIndex={-1}
			data-timeline-panel
			data-expanded={expanded || undefined}
			className={`relative outline-none flex flex-shrink-0 flex-col bg-transparent px-4 pb-4 motion-reduce:transition-none ${resizing ? "" : "transition-[height,max-height] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]"}`}
			style={
				customHeight !== null
					? { height: customHeight, minHeight: MIN_TIMELINE_HEIGHT, maxHeight: "none" }
					: {
							height: expanded ? "48%" : "calc(22% + 8px)",
							minHeight: 188,
							maxHeight: expanded ? "100%" : 288,
						}
			}
		>
			{/* Zoomy resize bar */}
			<div
				role="separator"
				aria-orientation="horizontal"
				aria-label={t("timeline.resize", "Drag to resize the timeline")}
				title={t("timeline.resize", "Drag to resize the timeline")}
				onPointerDown={startResize}
				onDoubleClick={() => saveHeight(null)}
				className="group absolute inset-x-0 -top-1.5 z-30 flex h-3 cursor-row-resize items-center justify-center"
			>
				<div
					className={`h-1 w-12 rounded-full transition-colors ${resizing ? "bg-[#2563EB]" : "bg-foreground/15 group-hover:bg-foreground/40"}`}
				/>
			</div>
			{canExpand ? (
				<Button
					type="button"
					variant="ghost"
					size="icon"
					className="absolute top-0 left-1/2 z-40 h-5 w-10 -translate-x-1/2 -translate-y-1/2 rounded-md border border-separator bg-editor-bg text-muted-foreground animate-in fade-in zoom-in-95 duration-200 motion-reduce:animate-none"
					title={toggleLabel}
					aria-label={toggleLabel}
					aria-expanded={expanded}
					onClick={() => {
						saveHeight(null); // the expand button goes back to the preset sizes
						setExpandRequested(!expanded);
					}}
				>
					<CaretUpIcon
						className={`size-3 transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none ${expanded ? "rotate-180" : ""}`}
						aria-hidden="true"
					/>
				</Button>
			) : null}
			<TimelineEditor
				zoomPresentationOptions={props.zoomPresentationOptions}
				ref={timelineRef}
				onTimelineZoomPositionChange={props.onTimelineZoomPositionChange}
				videoDuration={projection.timelineDuration}
				sourceDuration={projection.sourceDuration}
				currentTime={currentTime}
				playheadTime={projection.timelinePlayheadTime}
				onSeek={playback.handleTimelineSeek}
				videoPath={videoPath}
				videoSourcePath={videoSourcePath}
				cursorTelemetrySourcePath={cursorTelemetrySourcePath}
				cursorTelemetry={normalizedCursorTelemetry}
				zoomRegions={timeline.zoomRegions}
				onZoomAdded={zoomCommands.handleZoomAdded}
				onZoomSuggested={zoomCommands.handleZoomSuggested}
				onZoomSpanChange={zoomCommands.handleZoomSpanChange}
				onZoomDelete={zoomCommands.handleZoomDelete}
				onDuplicateSelectedRegion={props.onDuplicateSelectedRegion}
				onCopySelectedRegion={props.onCopySelectedRegion}
				onPasteCopiedRegion={props.onPasteCopiedRegion}
				onClearZooms={zoomCommands.handleClearZooms}
				selectedZoomId={timeline.selectedZoomId}
				onSelectZoom={zoomCommands.handleSelectZoom}
				trimRegions={timeline.trimRegions}
				clipRegions={timeline.clipRegions}
				onClipSplit={clipCommands.handleClipSplit}
				onClipMerge={clipCommands.handleClipMerge}
				canMergeClips={clipCommands.canMergeClips}
				onClipDelete={clipCommands.handleClipDelete}
				onClipSpanChange={clipCommands.handleClipSpanChange}
				selectedClipId={timeline.selectedClipId}
				onSelectClip={clipCommands.handleSelectClip}
				audioRegions={timeline.audioRegions}
				onAudioAdded={audioCommands.handleAudioAdded}
				onAudioSpanChange={audioCommands.handleAudioSpanChange}
				onAudioDelete={audioCommands.handleAudioDelete}
				selectedAudioId={timeline.selectedAudioId}
				onSelectAudio={audioCommands.handleSelectAudio}
				captionRegions={projection.effectiveCaptionRegions}
				onCaptionSpanChange={(id, span) => {
					const fragment = projection.effectiveCaptionRegions.find(
						(cue) => cue.id === id,
					);
					if (!fragment) return;
					captionCommands.handleCaptionRetime(
						fragment.sourceCueId,
						retimeCaptionFragment(fragment, span),
					);
				}}
				selectedCaptionId={
					projection.effectiveCaptionRegions.find(
						(cue) =>
							cue.sourceCueId === timeline.selectedCaptionId &&
							currentTime * 1000 >= cue.startMs &&
							currentTime * 1000 < cue.endMs,
					)?.id ??
					projection.effectiveCaptionRegions.find(
						(cue) => cue.sourceCueId === timeline.selectedCaptionId,
					)?.id ??
					null
				}
				onSelectCaption={(id) => {
					const fragment = projection.effectiveCaptionRegions.find(
						(cue) => cue.id === id,
					);
					captionCommands.handleSelectCaption(fragment?.sourceCueId ?? null);
					if (fragment) playback.handleTimelineSeek(fragment.startMs / 1000);
				}}
				onCaptionDelete={(id) => {
					const fragment = projection.effectiveCaptionRegions.find(
						(cue) => cue.id === id,
					);
					if (fragment) captionCommands.handleCaptionDelete(fragment.sourceCueId);
				}}
				onCaptionAdded={captionCommands.handleCaptionAdded}
				captionsEnabled={timeline.autoCaptionSettings.enabled}
				captionQuickAddEnabled={timeline.autoCaptionSettings.timelineQuickAdd}
				annotationRegions={timeline.annotationRegions}
				onAnnotationAdded={(span, trackIndex, type, placement) =>
					annotationCommands.handleAnnotationAdded(
						span,
						trackIndex,
						type,
						placement ?? props.getAnnotationPlacement?.() ?? undefined,
					)
				}
				onAnnotationSpanChange={annotationCommands.handleAnnotationSpanChange}
				onAnnotationDelete={annotationCommands.handleAnnotationDelete}
				selectedAnnotationId={timeline.selectedAnnotationId}
				onSelectAnnotation={(id) => {
					handleSelectAnnotation(id);
					const region = timeline.annotationRegions.find((region) => region.id === id);
					if (
						region &&
						(currentTime * 1000 < region.startMs || currentTime * 1000 >= region.endMs)
					) {
						playback.handleTimelineSeek(
							(region.startMs + Math.min(1, (region.endMs - region.startMs) / 2)) /
								1000,
						);
					}
				}}
				onTrackCountChange={setTrackCount}
				showSourceAudioTrack={timeline.clipRegions.some((clip) => clip.showSourceAudio)}
				sourceAudioResourceVersion={timeline.sourceAudioFallbackRefreshKey}
				sourceAudioTrackSettings={audio.getSourceAudioTrackSettingsForClip(
					timeline.selectedClipId,
				)}
				getSourceAudioTrackSettingsForClip={audio.getSourceAudioTrackSettingsForClip}
				onSelectedClipSourceAudioTrackVolumeChange={
					audio.onSelectedClipSourceAudioTrackVolumeChange
				}
				onSourceAudioAvailabilityChange={timeline.setHasClipSourceAudio}
				onSourceAudioTracksMetaChange={audio.onSourceAudioTracksMetaChange}
			/>
		</div>
	);
}
