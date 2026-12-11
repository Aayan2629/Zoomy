import { describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({ app: {}, dialog: {} }));

import { shouldOfferMoveToApplications } from "./moveToApplications";

describe("move to Applications", () => {
	it("asks only for a packaged Mac app outside Applications", () => {
		expect(
			shouldOfferMoveToApplications({
				platform: "darwin",
				isPackaged: true,
				isInApplicationsFolder: false,
			}),
		).toBe(true);
		expect(
			shouldOfferMoveToApplications({
				platform: "darwin",
				isPackaged: true,
				isInApplicationsFolder: true,
			}),
		).toBe(false);
		expect(
			shouldOfferMoveToApplications({
				platform: "darwin",
				isPackaged: false,
				isInApplicationsFolder: false,
			}),
		).toBe(false);
		expect(
			shouldOfferMoveToApplications({
				platform: "win32",
				isPackaged: true,
				isInApplicationsFolder: false,
			}),
		).toBe(false);
	});
});
