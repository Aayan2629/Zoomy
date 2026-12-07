#!/usr/bin/env node
/**
 * Zoomy: make `npm run dev` show "Zoomy" (name + icon) instead of "Electron".
 *
 * In dev, the app runs inside node_modules/electron's own Electron.app, so
 * macOS shows that bundle's name and icon in the menu bar and Dock. The Dock
 * label comes from the bundle's *folder* name, so this script renames
 * Electron.app to Zoomy.app (and tells the electron package where it went),
 * sets the name inside it, swaps in our icon, and re-signs it (ad hoc) so
 * macOS still launches it. Packaged builds aren't affected.
 *
 * Safe to run every time: it does nothing when already branded, does nothing
 * off macOS, and only warns (never fails `npm run dev`) if something goes wrong.
 * `npm install` restores the stock Electron.app; the next `npm run dev` re-brands it.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
	copyFileSync,
	existsSync,
	readFileSync,
	renameSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const NAME = "Zoomy";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ourIcon = path.join(root, "icons", "icons", "mac", "icon.icns");

function run(cmd, args) {
	return execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

const sha = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");

function main() {
	if (process.platform !== "darwin") return;

	// require("electron") from Node gives the path to the Electron binary.
	const require = createRequire(import.meta.url);
	const binary = require("electron");
	let appBundle = binary.slice(0, binary.indexOf(".app") + 4);
	const distDir = path.dirname(appBundle);
	const electronPkgDir = path.dirname(require.resolve("electron/package.json"));

	// 1) Folder name drives the Dock label: Electron.app -> Zoomy.app.
	const target = path.join(distDir, `${NAME}.app`);
	if (path.basename(appBundle) !== `${NAME}.app` && existsSync(appBundle)) {
		if (existsSync(target)) rmSync(target, { recursive: true, force: true });
		renameSync(appBundle, target);
		// electron/index.js reads path.txt to find the binary.
		writeFileSync(path.join(electronPkgDir, "path.txt"), `${NAME}.app/Contents/MacOS/Electron`);
		appBundle = target;
		console.log(`[zoomy] Renamed the dev app bundle to ${NAME}.app.`);
	}
	const plist = path.join(appBundle, "Contents", "Info.plist");
	if (!existsSync(plist) || !existsSync(ourIcon)) return;

	const read = (key) => {
		try {
			return run("plutil", ["-extract", key, "raw", "-o", "-", plist]);
		} catch {
			return "";
		}
	};
	const iconFile = read("CFBundleIconFile") || "electron.icns";
	const bundleIcon = path.join(
		appBundle,
		"Contents",
		"Resources",
		iconFile.endsWith(".icns") ? iconFile : `${iconFile}.icns`,
	);

	const alreadyBranded =
		read("CFBundleName") === NAME &&
		read("CFBundleDisplayName") === NAME &&
		existsSync(bundleIcon) &&
		sha(bundleIcon) === sha(ourIcon);
	if (alreadyBranded) return;

	for (const key of ["CFBundleName", "CFBundleDisplayName"]) {
		run("plutil", ["-replace", key, "-string", NAME, plist]);
	}
	copyFileSync(ourIcon, bundleIcon);
	// Editing the bundle breaks Electron's signature; re-sign it ad hoc so it still opens.
	run("codesign", ["--force", "--deep", "--sign", "-", appBundle]);
	// Nudge Finder/Dock to pick up the new name and icon.
	const now = new Date();
	utimesSync(appBundle, now, now);
	try {
		run(
			"/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister",
			["-f", appBundle],
		);
	} catch {
		// Optional: macOS picks it up on its own eventually.
	}
	console.log(`[zoomy] Dev app renamed to ${NAME} with the Zoomy icon.`);
}

try {
	main();
} catch (error) {
	console.warn(
		`[zoomy] Couldn't brand the dev app (it will still run as "Electron"): ${error instanceof Error ? error.message : error}`,
	);
}
