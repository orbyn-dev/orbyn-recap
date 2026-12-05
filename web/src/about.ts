// The About page: static text for people and crawlers alike, with the site's nav bar and theme.
// No ambient grid here: a long read stays on a plain page.
import "@fontsource-variable/geist";
import "@fontsource/jetbrains-mono/400.css";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/app.css";
import "./styles/about.css";
import { onNavigate, siteNav } from "./app/nav";
import { startAnalytics } from "./data/analytics";
import { initTheme } from "./ui/theme";

initTheme();
startAnalytics(); // pageviews only
// The bar's home link leaves this page for the app.
onNavigate((url) => location.assign(url));
document.getElementById("nav-slot")?.replaceWith(siteNav());
