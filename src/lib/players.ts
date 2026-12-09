import { z } from "zod";

export const playerFormSchema = z.object({
  name: z.string().trim().min(2, "Enter at least 2 characters.").max(40, "Name must be 40 characters or fewer."),
  skillRating: z.number().int().min(1).max(5),
});

export const playerRecordSchema = z.object({
  id: z.string(),
  name: z.string(),
  skillRating: z.number().int().min(1).max(5),
  isActive: z.boolean(),
  createdAt: z.string(),
});

export const playersSchema = z.array(playerRecordSchema);
export type Player = z.infer<typeof playerRecordSchema>;

export const skillNames: Record<number, string> = {
  1: "Beginner",
  2: "Developing",
  3: "Intermediate",
  4: "Advanced",
  5: "Competitive",
};

export const skillDescriptions: Record<number, string> = {
  1: "Learning the basics",
  2: "Building consistency",
  3: "Comfortable with the game",
  4: "Strong, experienced play",
  5: "Tournament-level play",
};

/** Return up to two uppercase initials for a player's avatar badge. */
export function getPlayerInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}
