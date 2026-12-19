/** @type {import("prettier").Config} */
const config = {
  semi: false,
  tabWidth: 2,
  trailingComma: "all",
  printWidth: 100,
  singleQuote: false,
  importOrderSeparation: true,
  importOrder: [
    "(.*)\\.(css)$",
    "^@/components/(.*)$",
    "^@/lib/(.*)$",
    "^@/(.*)$",
    "(.*)\\.(svg)$",
    "(.*)\\.(png|jpg|jpeg|gif|webp)$",
    "^[./]",
  ],
  plugins: ["@trivago/prettier-plugin-sort-imports"],
}

export default config
