import { z } from "zod";

export const playerFormSchema = z.object({
  name: z.string().trim().min(2, "Enter at least 2 characters.").max(40, "Name must be 40 characters or fewer."),
});

const playerRecordSchema = z.object({
  id: z.string(),
  name: z.string(),
  isActive: z.boolean(),
  createdAt: z.string(),
});

export const playersSchema = z.array(playerRecordSchema);
export type Player = z.infer<typeof playerRecordSchema>;

/** Return up to two uppercase initials for a player's avatar badge. */
export function getPlayerInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}
