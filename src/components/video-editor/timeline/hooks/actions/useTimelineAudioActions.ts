import { useCallback, useMemo } from "react";
import { resolveMediaElementSource } from "@/lib/exporter/localMediaSource";
import type { TimelineAudioRegion } from "../../core/timelineTypes";
import { resolveAudioPlacement } from "../utils/timelineAudioPlacement";
import { timelineNotifications } from "../utils/timelineNotifications";

interface AudioFilePickerResult {
	success: boolean;
	path?: string;
}

interface TimelineAudioActionsDeps {
	openFilePicker: () => Promise<AudioFilePickerResult | null | undefined>;
	probeAudioDurationMs: (audioPath: string) => Promise<number>;
	reportError: (title: string, description: string) => void;
}

interface UseTimelineAudioActionsParams {
	timeline: {
		videoDuration: number;
		totalMs: number;
		currentTimeMs: number;
	};
	regions: {
		audio: TimelineAudioRegion[];
	};
	onAudioAdded?: (
		span: { start: number; end: number },
		audioPath: string,
		trackIndex?: number,
		options?: { select?: boolean },
	) => void;
	deps?: Partial<TimelineAudioActionsDeps>;
}

async function defaultOpenFilePicker(): Promise<AudioFilePickerResult | null | undefined> {
	return window.electronAPI.openAudioFilePicker();
}

async function defaultProbeAudioDurationMs(audioPath: string): Promise<number> {
	const resolved = await resolveMediaElementSource(audioPath);
	return new Promise<number>((resolve) => {
		const audio = new Audio();
		const cleanup = () => {
			audio.removeAttribute("src");
			audio.load();
			resolved.revoke();
		};

		audio.addEventListener(
			"loadedmetadata",
			() => {
				resolve(Math.round(audio.duration * 1000));
				cleanup();
			},
			{ once: true },
		);
		audio.addEventListener(
			"error",
			() => {
				resolve(0);
				cleanup();
			},
			{ once: true },
		);
		audio.src = resolved.src;
	});
}

function buildTimelineAudioActionsDeps(
	overrides?: Partial<TimelineAudioActionsDeps>,
): TimelineAudioActionsDeps {
	return {
		openFilePicker: overrides?.openFilePicker ?? defaultOpenFilePicker,
		probeAudioDurationMs: overrides?.probeAudioDurationMs ?? defaultProbeAudioDurationMs,
		reportError: overrides?.reportError ?? timelineNotifications.error,
	};
}

export function useTimelineAudioActions({
	timeline,
	regions,
	onAudioAdded,
	deps: depsOverrides,
}: UseTimelineAudioActionsParams) {
	const { videoDuration, totalMs, currentTimeMs } = timeline;
	const { audio: audioRegions } = regions;
	const deps = useMemo(() => buildTimelineAudioActionsDeps(depsOverrides), [depsOverrides]);

	/** Place an audio file (already on disk and approved) at the playhead. */
	const placeAudioFile = useCallback(
		async (
			audioPath: string,
			preferredTrackIndex?: number,
			/** select: false keeps the current tab/selection (used by sound effects). */
			options?: { select?: boolean },
		) => {
			if (!videoDuration || videoDuration === 0 || totalMs === 0 || !onAudioAdded) {
				return;
			}
			const audioDurationMs = await deps.probeAudioDurationMs(audioPath);
			if (audioDurationMs <= 0) {
				deps.reportError(
					"Could not read audio file",
					"The selected file may be corrupted or in an unsupported format.",
				);
				return;
			}

			let startPos = Math.max(0, Math.min(currentTimeMs, totalMs));
			// Zoomy: with the playhead at (or very near) the end there's no room after it,
			// so slide the sound back to finish exactly at the end instead of failing.
			const minRoomMs = Math.min(audioDurationMs, 250);
			if (totalMs - startPos < minRoomMs) {
				startPos = Math.max(0, totalMs - audioDurationMs);
			}
			if (totalMs - startPos <= 0) {
				deps.reportError(
					"Cannot place audio here",
					"There is no remaining space at the current playhead position.",
				);
				return;
			}

			// Try the playhead first; if every track is busy there, still place the
			// sound on a fresh track rather than refusing (each track is its own lane).
			const placement =
				resolveAudioPlacement({
					audioRegions,
					startPos,
					totalMs,
					audioDurationMs,
					preferredTrackIndex,
				}) ??
				resolveAudioPlacement({
					audioRegions,
					startPos,
					totalMs,
					audioDurationMs,
					preferredTrackIndex:
						audioRegions.reduce(
							(max, region) => Math.max(max, region.trackIndex ?? 0),
							0,
						) + 1,
				});
			if (!placement) {
				deps.reportError(
					"Cannot place audio here",
					"Audio region already exists at this location or not enough space available.",
				);
				return;
			}

			onAudioAdded(
				{ start: startPos, end: startPos + placement.durationMs },
				audioPath,
				placement.trackIndex,
				options,
			);
		},
		[videoDuration, totalMs, onAudioAdded, deps, currentTimeMs, audioRegions],
	);

	const handleAddAudio = useCallback(
		async (preferredTrackIndex?: number) => {
			if (!videoDuration || videoDuration === 0 || totalMs === 0 || !onAudioAdded) {
				return;
			}
			const result = await deps.openFilePicker();
			if (!result?.success || !result.path) {
				return;
			}
			await placeAudioFile(result.path, preferredTrackIndex);
		},
		[videoDuration, totalMs, onAudioAdded, deps, placeAudioFile],
	);

	return { handleAddAudio, handleAddAudioFile: placeAudioFile };
}
