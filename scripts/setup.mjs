// Runs after `npm install`: creates the files that hold your own settings, which git
// ignores. Files that already exist are left alone.
import { constants, copyFileSync } from "node:fs";

for (const [example, own] of [
	["settings.example.json", "settings.json"],
	[".dev.vars.example", ".dev.vars"],
]) {
	try {
		copyFileSync(example, own, constants.COPYFILE_EXCL);
		console.log(`Created ${own}`);
	} catch (error) {
		if (error.code !== "EEXIST") {
			throw error;
		}
	}
}
