import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import "./index.css"
import App from "./App"
import { PAGES } from "./data"

// ?theme=soft | ?theme=arcade picks the style variant (default soft)
document.documentElement.dataset.theme = new URLSearchParams(location.search).get("theme") === "arcade" ? "arcade" : "soft"

// ?empty in the address shows the empty state
const pages = location.search.includes("empty") ? [] : PAGES
createRoot(document.getElementById("root")!).render(<StrictMode><App pages={pages} /></StrictMode>)
