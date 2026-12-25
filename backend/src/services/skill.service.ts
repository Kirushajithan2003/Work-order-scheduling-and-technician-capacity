import { skillRepository } from "../repositories/skill.repository";
import { conflict } from "../utils/errors";
import type { CreateSkillInput } from "../validators/skill.validator";

function deriveSkillCode(name: string): string {
  const normalized = name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return (normalized || "SKILL").slice(0, 20);
}

export const skillService = {
  listSkills() {
    return skillRepository.findAll();
  },

  async createSkill(input: CreateSkillInput) {
    const code = input.code ?? deriveSkillCode(input.name);
    const existing = await skillRepository.findByNameOrCode(input.name, code);
    if (existing) {
      throw conflict(
        `Skill with name '${input.name}' or code '${code}' already exists`,
        "SKILL_ALREADY_EXISTS"
      );
    }

    return skillRepository.create({
      name: input.name,
      code,
      description: input.description
    });
  }
};
