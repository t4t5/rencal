import { cleanup, effect, lifecycle, openUrl, signal, Text, View } from "nsh"
import { Button as BaseButton } from "nsh/base"

import {
  ErrorText,
  SettingsContent,
  SettingsRow,
  SettingsSection,
} from "@/components/settings/SettingsContent"
import { Switch } from "@/components/ui/switch"

import { api, getErrorMessage, type Skill, type SkillsStatus } from "@/lib/api"
import { logger } from "@/lib/logger"
import { cn } from "@/lib/utils"

import { typography } from "@/themes"

type SkillState = SkillsStatus["skills"][number]

const SKILLS: { skill: Skill; label: string; description: string }[] = [
  {
    skill: "caldir",
    label: "caldir",
    description: "Read, create and edit your events with the caldir CLI.",
  },
  {
    skill: "rencal",
    label: "renCal",
    description: "Build your own renCal views, themes and providers.",
  },
]

const CALDIR_INSTALL_URL = "https://caldir.org/quickstart/"

/** "a, b and c". */
export function joinNames(names: readonly string[]): string {
  if (names.length < 2) return names.join("")
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
}

export function AgentsPage() {
  const status = signal<SkillsStatus | null>(null)

  // The caldir CLI or a new agent may have been installed while renCal was in the background.
  effect(() => {
    lifecycle()
    let cancelled = false
    api.agents
      .skills()
      .then((next) => {
        if (!cancelled) status.set(next)
      })
      .catch((error: unknown) => logger.error("Failed to check agent skills", error))
    return () => {
      cancelled = true
    }
  })

  return (
    <If when={status()}>
      {(current) => (
        <If
          when={current().supported}
          else={
            <SettingsContent>
              <Text class={cn(typography.body(), "w-[400px] text-muted-foreground")}>
                Installing agent skills is supported on Linux and macOS.
              </Text>
            </SettingsContent>
          }
        >
          <SettingsContent>
            <SettingsSection
              title="Skills"
              footer={
                current().skills.every((state) => state.agents.length === 0)
                  ? "No supported coding agent was found in your home folder."
                  : "Turn a skill on to install it for your coding agents."
              }
            >
              <Each of={SKILLS} key={(item) => item.skill}>
                {(item) => (
                  <If when={current().skills.find((state) => state.skill === item().skill)}>
                    {(state) => (
                      <SkillRow
                        state={state()}
                        label={item().label}
                        description={item().description}
                        onChange={(next) => status.set(next)}
                      />
                    )}
                  </If>
                )}
              </Each>
            </SettingsSection>
          </SettingsContent>
        </If>
      )}
    </If>
  )
}

function SkillRow(props: {
  state: SkillState
  label: string
  description: string
  onChange: (status: SkillsStatus) => void
}) {
  const busy = signal(false)
  const error = signal<string | null>(null)
  let gone = false
  cleanup(() => {
    gone = true
  })

  const agentsWith = (link: SkillState["agents"][number]["link"]) =>
    props.state.agents.filter((agent) => agent.link === link).map((agent) => agent.name)
  const missing = () => agentsWith("missing")
  const installed = () => agentsWith("linked").length > 0

  const run = async (install: boolean) => {
    busy.set(true)
    error.set(null)
    try {
      const next = await (install
        ? api.agents.installSkill(props.state.skill)
        : api.agents.uninstallSkill(props.state.skill))
      if (!gone) props.onChange(next)
    } catch (e) {
      if (gone) return
      error.set(
        getErrorMessage(e, install ? "Failed to add the skill" : "Failed to remove the skill"),
      )
    } finally {
      // The new status can rebuild this row.
      if (!gone) busy.set(false)
    }
  }

  return (
    <SettingsRow
      label={props.label}
      description={props.description}
      detail={
        <>
          <If when={!props.state.available}>
            <View class="flex-row gap-1">
              <Text class={cn(typography.caption(), "text-muted-foreground")}>
                Needs the caldir CLI.
              </Text>
              <BaseButton onPress={() => void openUrl(CALDIR_INSTALL_URL)}>
                <Text class={cn(typography.caption(), "text-primary hover:underline")}>
                  Install it
                </Text>
              </BaseButton>
            </View>
          </If>
          <If when={installed() && missing().length > 0}>
            <BaseButton class="self-start" disabled={busy()} onPress={() => void run(true)}>
              <Text class={cn(typography.caption(), "text-primary hover:underline")}>
                Add to {joinNames(missing())}
              </Text>
            </BaseButton>
          </If>
          <ErrorText message={error()} class={typography.caption()} />
        </>
      }
    >
      <Switch
        accessibilityLabel={props.label}
        checked={installed()}
        disabled={busy() || !props.state.available || props.state.agents.length === 0}
        onChange={(checked) => void run(checked)}
      />
    </SettingsRow>
  )
}
