import { View } from "nsh"

import { CommandTooltip } from "@/features/shortcuts/CommandTooltip"

import { SearchIcon } from "@/icons"
import { Button } from "@/ui/button"

import { setSearchOpen } from "./search"

/** Opens the search palette, from the main header or the narrow window's sidebar toolbar. */
export function SearchButton() {
  return (
    <View tooltip={<CommandTooltip text="Search" action="search.open" />}>
      <Button
        variant="secondary"
        size="icon"
        glass
        accessibilityLabel="Search"
        onPress={() => setSearchOpen(true)}
      >
        <SearchIcon />
      </Button>
    </View>
  )
}
