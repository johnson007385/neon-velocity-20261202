// NEON VELOCITY — the file the make.fun grader runs to collect this entry.
//
// What this file does, in plain terms: it takes the finished browser game that
// lives beside it (the playable files under game/, plus the three race photos
// under screenshots/) and lays a copy of both into the grader's hand-in folder,
// then asks the vendored make.fun helper to write the dossier.json summary the
// judge reads. Nothing here draws a frame or moves a car — the race itself
// boots from game/index.html, which loads game/src/main.js in the browser.
//
// The race being handed in: a top-down neon circuit race on a 1280 by 720
// track, three laps to win, four cars on the grid (YOU against VOLT, NOVA and
// ORBIT), three green boost pads around the loop, arrows or WASD to steer,
// Space to boost. Best total time is remembered in the browser between visits.
//
// Run it anywhere outside the grader with an output folder of your choosing:
//   MAKEFUN_OUTPUT_DIR=./out node main.ts
// Leave the variable unset and it hands the entry to /output, where the
// grader expects it.

import * as nodeFs from "node:fs";
import * as nodePath from "node:path";
import { fileURLToPath as pathFromFileUrl } from "node:url";
import { buildDossier as assembleDossier, DossierError as DossierRefused } from "./vendor/makefun-game.ts";

const RACE_NAME = "NEON VELOCITY";
const RACE_LAPS = 3;
const GRID_CARS = ["YOU", "VOLT", "NOVA", "ORBIT"];
const BOOST_PAD_COUNT = 3;
const PLAYFIELD = { wide: 1280, tall: 720 };

function folderOfThisFile(): string {
  return nodePath.dirname(pathFromFileUrl(import.meta.url));
}

function handInFolder(): string {
  const chosen = process.env.MAKEFUN_OUTPUT_DIR;
  return chosen !== undefined && chosen !== "" ? chosen : "/output";
}

function failWhenMissing(path: string, label: string): void {
  if (nodeFs.existsSync(path) === false) {
    throw new Error(`${RACE_NAME}: cannot hand in without ${label} at ${path}`);
  }
}

function tallyFiles(folder: string): number {
  let total = 0;
  for (const entry of nodeFs.readdirSync(folder, { withFileTypes: true })) {
    const child = nodePath.join(folder, entry.name);
    total += entry.isDirectory() ? tallyFiles(child) : 1;
  }
  return total;
}

function shotNames(folder: string): string[] {
  return nodeFs
    .readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isFile() === true)
    .map((entry) => entry.name)
    .filter((name) => name.endsWith(".jpg") === true || name.endsWith(".jpeg") === true || name.endsWith(".png") === true)
    .sort();
}

function layOutPayload(sourceRoot: string, targetRoot: string): { gameFiles: number; shots: string[] } {
  const gameSource = nodePath.join(sourceRoot, "game");
  const shotsSource = nodePath.join(sourceRoot, "screenshots");
  failWhenMissing(nodePath.join(gameSource, "index.html"), "the playable page game/index.html");
  failWhenMissing(nodePath.join(gameSource, "src", "main.js"), "the browser boot file game/src/main.js");
  failWhenMissing(shotsSource, "the screenshots folder");
  const shots = shotNames(shotsSource);
  if (shots.length === 0) {
    throw new Error(`${RACE_NAME}: screenshots/ holds no race photo to show the judge`);
  }
  nodeFs.mkdirSync(targetRoot, { recursive: true });
  nodeFs.cpSync(gameSource, nodePath.join(targetRoot, "game"), { recursive: true });
  nodeFs.cpSync(shotsSource, nodePath.join(targetRoot, "screenshots"), { recursive: true });
  return { gameFiles: tallyFiles(gameSource), shots };
}

function writeSummary(targetRoot: string): number {
  const dossierBytes = assembleDossier(targetRoot, {
    game_path_max_bytes: 1000,
    game_max_bytes: 50331648,
    game_max_files: 993,
    screenshots: { max_bytes: 262144, max: 4 },
    text_max_bytes: 163840,
  });
  const dossierPath = nodePath.join(targetRoot, "dossier.json");
  nodeFs.writeFileSync(dossierPath, dossierBytes);
  return nodeFs.statSync(dossierPath).size;
}

function handIn(): void {
  const sourceRoot = folderOfThisFile();
  const targetRoot = handInFolder();
  const payload = layOutPayload(sourceRoot, targetRoot);
  const dossierSize = writeSummary(targetRoot);
  console.log(
    `${RACE_NAME} handed in: ${payload.gameFiles} game files, ${payload.shots.length} screenshots ` +
      `(${payload.shots.join(", ")}), ${RACE_LAPS} laps, ${GRID_CARS.length} cars on the grid, ` +
      `${BOOST_PAD_COUNT} boost pads, ${PLAYFIELD.wide}x${PLAYFIELD.tall} track, dossier.json ${dossierSize} bytes -> ${targetRoot}`,
  );
}

try {
  handIn();
} catch (problem) {
  if (problem instanceof DossierRefused) {
    console.error(`${RACE_NAME}: the dossier was refused — ${problem.message}`);
  } else if (problem instanceof Error) {
    console.error(`${RACE_NAME}: hand-in stopped — ${problem.message}`);
  } else {
    console.error(`${RACE_NAME}: hand-in stopped — ${String(problem)}`);
  }
  process.exit(1);
}
