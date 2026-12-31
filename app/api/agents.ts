import { Agents, type Skill, type SkillsStatus } from "rencal/native"

export type { Skill, SkillsStatus }

/** Skills renCal installs for coding agents. Install and uninstall resolve with the new status. */
export const agents = {
  skills: (): Promise<SkillsStatus> => Agents.skills(),
  installSkill: (skill: Skill): Promise<SkillsStatus> => Agents.installSkill(skill),
  uninstallSkill: (skill: Skill): Promise<SkillsStatus> => Agents.uninstallSkill(skill),
} as const
