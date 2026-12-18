import { expect, open, test } from "nsh/test"

// The first letter shows the field's outline and clear button: the keys after it
// must still reach the field.
test("compose: typing after C goes on past the first letter", async () => {
  const app = await open("../../../App.tsx", { width: 1400, height: 900, platform: "macos" })
  await app.waitFor("id:compose-event")
  await app.keyboard.press("c")
  await app.waitFor("text:Meeting at 3pm")
  for (const key of "lunch") await app.keyboard.press(key)
  expect(app.value("id:compose-input")).toBe("lunch")
  await app.keyboard.press("escape")
  await app.keyboard.press("escape")
})
