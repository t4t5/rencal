// Ship the TSX the app uses. NSH compiles it together with the plugin so its
// signals, JSX and theme tokens get exactly the same transforms.
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import ts from "typescript"

const app = fileURLToPath(new URL("../app", import.meta.url))
const runtime = fileURLToPath(new URL("../packages/sdk-nsh/runtime", import.meta.url))
const visited = new Set()

function copy(file) {
  if (visited.has(file)) return
  visited.add(file)
  const target = join(runtime, relative(app, file))
  mkdirSync(dirname(target), { recursive: true })
  copyFileSync(file, target)
  if (!/\.tsx?$/.test(file)) return

  const source = readFileSync(file, "utf8")
  for (const { fileName: name } of ts.preProcessFile(source, true, true).importedFiles) {
    if (name === "nsh" || name.startsWith("nsh/")) continue
    const path = name === "@js-temporal/polyfill" ? "@/lib/temporal" : name
    const base = path.startsWith("@/") ? resolve(app, path.slice(2)) : resolve(dirname(file), path)
    const dependency = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]
      .map((suffix) => base + suffix)
      .find((candidate) => /\.(tsx?|json|svg)$/.test(candidate) && existsSync(candidate))
    if (!dependency || relative(app, dependency).startsWith("..")) {
      throw new Error(`Unexpected SDK import "${name}" in ${file}`)
    }
    copy(dependency)
  }
}

rmSync(runtime, { recursive: true, force: true })
copy(join(app, "sdk/index.tsx"))
