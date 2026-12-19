#!/usr/bin/env node
import { execFileSync } from "node:child_process"
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs"
import { dirname, extname, join, resolve } from "node:path"
import { parse } from "smol-toml"

// A dual plugin can keep its React project at the root and its NSH project in nsh/.
const root = existsSync("rencal-plugin.toml") ? "." : ".."
const manifest = parse(readFileSync(join(root, "rencal-plugin.toml"), "utf8"))
const contributions = manifest.contributes?.views ?? []
const views = contributions.filter((view) => view.bundle)
if (!views?.length) throw new Error("Declare a bundle in [[contributes.views]] first")

function init() {
  const configs = {
    "nsh.json": {
      name: manifest.name,
      id: manifest.id,
      nsh: "~0.10",
      version: "1.0.0",
      build: 1,
      theme: "./.nsh/sdk/theme.json",
      capabilities: { host: ["rencal.*"], clipboard: true },
      resolve: {
        alias: {
          "@rencomputer/rencal-sdk": "./.nsh/sdk/sdk/index.tsx",
          "@js-temporal/polyfill": "./.nsh/sdk/lib/temporal.ts",
          "@": "./.nsh/sdk/",
        },
      },
    },
    "tsconfig.json": {
      extends: "./.nsh/tsconfig.json",
      compilerOptions: {
        paths: {
          nsh: ["./.nsh/types/nsh/index.d.ts"],
          "nsh/*": ["./.nsh/types/nsh/*.d.ts"],
          "@rencomputer/rencal-sdk": ["./.nsh/sdk/sdk/index.tsx"],
          "@js-temporal/polyfill": ["./.nsh/sdk/lib/temporal.ts"],
          "@/*": ["./.nsh/sdk/*"],
          "*": ["./.nsh/types/*.d.ts"],
        },
      },
      include: ["*.tsx", "src/**/*.ts", "src/**/*.tsx"],
      exclude: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    },
  }
  for (const [file, config] of Object.entries(configs)) {
    if (!existsSync(file)) writeFileSync(file, JSON.stringify(config, null, 2) + "\n")
  }
}

// Releases are flat. Inline NSH's imported images so no asset directory is
// required and two views can safely use different images with the same name.
function singleFile(out) {
  const types = {
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
  }
  let code = readFileSync(join(out, "bundle.js"), "utf8")
  const assets = join(out, "assets")
  if (existsSync(assets)) {
    for (const entry of readdirSync(assets, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile()) continue
      const file = join(entry.parentPath, entry.name)
      const url = "asset:/" + file.slice(assets.length + 1)
      const type = types[extname(file)]
      if (!type) throw new Error(`Unsupported plugin asset: ${file}`)
      // The release minifier uses backticks as well as string literals.
      const data = `data:${type};base64,${readFileSync(file, "base64")}`
      for (const quote of ['"', "'", "`"]) {
        code = code.replaceAll(quote + url + quote, quote + data + quote)
      }
    }
  }
  if (code.includes("asset:/")) throw new Error("Unresolved asset URL in the bundle")
  return code
}

function build() {
  const outputs = new Set(contributions.map((view) => view.script))
  for (const { id, bundle } of views) {
    if (!/^[a-z0-9-]+$/.test(id) || !/^dist\/[\w.-]+\.js$/.test(bundle) || outputs.has(bundle)) {
      throw new Error(`View "${id}" needs its own bundle path, e.g. dist/${id}.nsh.js`)
    }
    outputs.add(bundle)
    const entry = views.length === 1 && existsSync("App.tsx") ? "App.tsx" : `${id}.tsx`
    const out = `.nsh/out/${id}`
    execFileSync("nsh", ["build", entry, "--out", out, "--release"], { stdio: "inherit" })
    const target = resolve(root, bundle)
    mkdirSync(dirname(target), { recursive: true })
    const code = singleFile(out)
    if (Buffer.byteLength(code) > 2 * 1024 * 1024)
      throw new Error("View exceeds renCal's 2 MiB script limit")
    writeFileSync(target, code)
    console.log(`Built ${target}`)
  }
}

const command = process.argv[2]
if (!["init", "check", "build"].includes(command))
  throw new Error("Usage: rencal-sdk init|check|build")
cpSync(new URL("../runtime", import.meta.url), ".nsh/sdk", { recursive: true })
if (command === "init") init()
if (command === "check") execFileSync("nsh", ["check"], { stdio: "inherit" })
if (command === "build") build()
