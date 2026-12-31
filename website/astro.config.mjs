import starlight from "@astrojs/starlight"
import tailwindcss from "@tailwindcss/vite"
import { defineConfig } from "astro/config"
import starlightThemeRapide from "starlight-theme-rapide"

import { site } from "./src/site"
import starlightRenTheme from "./src/starlight-ren-theme"

const sidebarItems = [
  {
    label: "Getting started",
    items: [{ label: "Installation", slug: "docs/installation" }],
  },
  {
    label: "User Manual",
    items: [
      { label: "Calendar Data", slug: "docs/calendar-data" },
      { label: "Keyboard Shortcuts", slug: "docs/keyboard-shortcuts" },
      { label: "Themes", slug: "docs/themes" },
      { label: "Agents", slug: "docs/agents" },
      { label: "Omarchy Widget", slug: "docs/omarchy-widget" },
      { label: "Developers", slug: "docs/developers" },
    ],
  },
  {
    label: "Plugins",
    items: [
      { label: "Install Plugins", slug: "docs/plugins/install" },
      { label: "Create a Plugin", slug: "docs/plugins/create" },
      { label: "View Plugins", slug: "docs/plugins/views" },
      { label: "Theme Plugins", slug: "docs/plugins/themes" },
      { label: "Provider Plugins", slug: "docs/plugins/providers" },
      { label: "Publish a Plugin", slug: "docs/plugins/publish" },
    ],
  },
  {
    label: "Help",
    items: [{ label: "Troubleshooting", slug: "docs/troubleshooting" }],
  },
]

export default defineConfig({
  // Required for the generated sitemap and for canonical / Open Graph URLs.
  site: site.url,
  // Cloudflare Pages serves directory-style pages at their trailing-slash URL
  // (and 308-redirects the bare path), so emit those URLs everywhere.
  trailingSlash: "always",
  redirects: {
    "/docs": `/${sidebarItems[0].items[0].slug}/`,
  },
  vite: {
    plugins: [tailwindcss()],
  },
  integrations: [
    starlight({
      title: site.title,
      description: site.description,
      plugins: [starlightThemeRapide(), starlightRenTheme()],
      customCss: ["/src/styles/fonts.css"],
      head: [
        { tag: "meta", attrs: { property: "og:image", content: site.ogImage } },
        { tag: "meta", attrs: { name: "twitter:image", content: site.ogImage } },
        { tag: "link", attrs: { rel: "icon", type: "image/svg+xml", href: site.favicon } },
        { tag: "link", attrs: { rel: "preconnect", href: "https://fonts.googleapis.com" } },
        {
          tag: "link",
          attrs: { rel: "preconnect", href: "https://fonts.gstatic.com", crossorigin: true },
        },
        {
          tag: "link",
          attrs: {
            rel: "stylesheet",
            href: site.fontStylesheet,
          },
        },
        {
          tag: "script",
          attrs: {
            defer: true,
            "data-domain": site.analyticsDomain,
            src: site.analyticsScript,
          },
        },
      ],
      sidebar: sidebarItems,
    }),
  ],
})
