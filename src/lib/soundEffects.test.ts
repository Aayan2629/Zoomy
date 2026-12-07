import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BUILT_IN_PRESETS } from "./popupPresets";
import { SOUND_EFFECTS } from "./soundEffects";

const sfxDir = path.resolve(__dirname, "../../public/sfx");

describe("sound effects", () => {
	it("every listed sound is a real WAV in public/sfx", () => {
		for (const sound of SOUND_EFFECTS) {
			const file = path.join(sfxDir, sound.file);
			expect(existsSync(file), sound.file).toBe(true);
			expect(readFileSync(file).subarray(0, 4).toString()).toBe("RIFF");
		}
	});

	it("every design's sound exists and uses a safe file name", () => {
		for (const preset of BUILT_IN_PRESETS) {
			if (!preset.sound) continue;
			expect(preset.sound).toMatch(/^[a-z0-9-]+\.wav$/);
			expect(
				SOUND_EFFECTS.some((sound) => sound.file === preset.sound),
				preset.id,
			).toBe(true);
		}
	});
});
