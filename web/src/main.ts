// Entry for index.html: theme, the field of day cells, the on-screen keyboard mode, then the router.

import "@fontsource-variable/geist";
import "@fontsource/jetbrains-mono/400.css";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/app.css";
import "./styles/story.css";
import "./styles/share.css";
import "./styles/game.css";
import "./styles/about.css";

import { startAnalytics } from "./data/analytics";
import { startRouter } from "./app/router";
import { initKeyboardMode } from "./app/keyboard";
import { startAmbient } from "./field/ambient";
import { Field } from "./field/field";
import { initTheme, onTheme } from "./ui/theme";

initTheme();
const ambientField = startAmbient();
if (new URLSearchParams(location.search).has("ambient-cost")) (window as unknown as { __ambient: unknown }).__ambient = ambientField;

const app = document.getElementById("app")!;

initKeyboardMode();
// One cell for each day of a leap year; a common year leaves one cell unused.
const field = new Field(document.getElementById("field") as HTMLCanvasElement, 366);
onTheme(() => field.readPalette());

startRouter(app, field);
startAnalytics(); // after the first paint: see data/analytics.ts
