// The About page: static text for people and crawlers alike, with the site's nav bar and theme.
// No ambient grid here: a long read stays on a plain page.
import "@fontsource-variable/geist";
import "@fontsource/jetbrains-mono/400.css";
import "./tokens.css";
import "./style.css";
import { onNavigate, siteNav } from "./nav";
import { initTheme } from "./theme";

initTheme();
// The bar's home link leaves this page for the app.
onNavigate((url) => location.assign(url));
document.getElementById("nav-slot")?.replaceWith(siteNav());
