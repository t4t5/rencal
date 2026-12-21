// Ship the TSX the app uses. NSH compiles it together with the plugin so its
// signals, JSX and theme tokens get exactly the same transforms.
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs"
import { dirname, join, relative, resolve, sep } from "node:path"
import { fileURLToPath } from "node:url"
import ts from "typescript"

const app = fileURLToPath(new URL("../app", import.meta.url))
const runtime = fileURLToPath(new URL("../packages/sdk/runtime", import.meta.url))
const visited = new Set()

// A plugin's engine has none of renCal's state or backend, so nothing the SDK
// reaches may import these, not even a type: preProcessFile follows those too.
const APP_ONLY = ["stores", "features", "shell", "api", "dev"]

function copy(file, importers = []) {
  if (visited.has(file)) return
  visited.add(file)
  const chain = [...importers, relative(app, file)]
  if (APP_ONLY.includes(chain.at(-1).split(sep)[0])) {
    throw new Error(`The view SDK can't ship app-only code:\n  ${chain.join("\n  imports ")}`)
  }
  const target = join(runtime, relative(app, file))
  mkdirSync(dirname(target), { recursive: true })
  copyFileSync(file, target)
  if (!/\.tsx?$/.test(file)) return

  const source = readFileSync(file, "utf8")
  for (const { fileName: path } of ts.preProcessFile(source, true, true).importedFiles) {
    if (path === "nsh" || path.startsWith("nsh/")) continue
    const base = path.startsWith("@/") ? resolve(app, path.slice(2)) : resolve(dirname(file), path)
    const dependency = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]
      .map((suffix) => base + suffix)
      .find((candidate) => /\.(tsx?|json|svg)$/.test(candidate) && existsSync(candidate))
    if (!dependency || relative(app, dependency).startsWith("..")) {
      throw new Error(`Unexpected SDK import "${path}" in ${file}`)
    }
    copy(dependency, chain)
  }
}

rmSync(runtime, { recursive: true, force: true })
copy(join(app, "sdk/index.tsx"))
