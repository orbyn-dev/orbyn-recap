// story/ owns the scenes, the player and the summary: everything that plays after the loader.
// The story: the player given the scenes of one person's year, then the summary. Playing it as a game puts a question before each scene.

import type { Recap } from "../data/api";
import type { Field } from "../field/field";
import { track } from "../data/analytics";
import { gate, newGame, scoreRow, withGuess } from "../game/guess";
import { playScenes } from "./player";
import { SCENE_IDS, sceneFactories } from "./scenes";
import { summaryScene } from "./summary";

/** `guess` plays the story as a game: a question card before each round's scene (see guess.ts). */
export function playStory(root: HTMLElement, recap: Recap, field: Field, onExit: () => void, compareTo?: (login: string) => void, guess = false): () => void {
  const game = guess ? newGame(recap) : null;
  const labels = ["Hello", "Total", "By weekday", "By month", "Longest streak", "Languages", "With others", "Repositories", "Persona", "Summary"];
  const mode = guess ? "guess" : "story";
  // Which scenes were shown in this visit: the finish counts only when the whole story was played.
  const seen = new Set<number>();
  let total = 0;
  let completed = false;
  const player = playScenes(root, {
    field,
    labels,
    onExit,
    onScene: (index, scene, count) => {
      total = count;
      seen.add(index);
      track("scene_viewed", { scene, index, total, mode, compare: false });
    },
    guard: game ? (from, to) => gate(game, SCENE_IDS, from, to) : undefined,
    scenes: (go) => [
      ...(game ? withGuess(game, SCENE_IDS, sceneFactories(recap, field), go) : sceneFactories(recap, field)),
      () => {
        // Watch again keeps the mode: a game starts over with every card back.
        const replay = () => {
          game?.answers.clear();
          go(0, true);
        };
        const score = game ? scoreRow(game, recap) : null;
        // Reached by playing the scenes before it (not by jumping straight here).
        const finished = total > 0 && seen.size >= total - 1;
        if (finished && !completed) {
          completed = true;
          track("story_completed", { mode, scenes: SCENE_IDS.length + 1 });
        }
        return summaryScene(recap, { replay: { label: "Watch again", run: replay }, restart: onExit, compare: compareTo }, field, { ...(score ? { score: score.row, shareSuffix: score.suffix } : {}), survey: finished });
      },
    ],
  });
  return player.stop;
}
