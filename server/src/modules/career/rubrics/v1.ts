export type Role = "frontend" | "backend" | "fullstack" | "custom";
export interface Criterion { id: string; title: string; weight: number; description: string; evidence: string; source: "self_reported" | "imported" }
const common: Criterion[] = [
  { id: "skills-practice", title: "Skills practice", weight: 2, description: "Skills actively practiced", evidence: "Count of practicing skills in this workspace", source: "imported" },
  { id: "published-projects", title: "Published projects", weight: 3, description: "Projects shared publicly", evidence: "Count of published projects, mapped to 0–3", source: "imported" },
  { id: "live-projects", title: "Project live links", weight: 2, description: "Published projects with a live link", evidence: "Count of published projects with liveUrl, mapped to 0–3", source: "imported" },
  { id: "resume", title: "Resume completeness", weight: 2, description: "An active resume is available", evidence: "Presence of active resume", source: "imported" },
  { id: "coding-profiles", title: "Coding profiles", weight: 1, description: "Coding profile links are configured", evidence: "Count of linked coding profiles, mapped to 0–3", source: "imported" },
  { id: "interview-preparation", title: "Interview preparation", weight: 2, description: "Your self-reported preparation", evidence: "Owner response and optional evidence references", source: "self_reported" },
  { id: "role-requirements", title: "Role requirements", weight: 3, description: "Your self-reported alignment with target role requirements", evidence: "Owner response and optional evidence references", source: "self_reported" },
];
const roleFocus: Record<Role, string> = { frontend: "Frontend role focus", backend: "Backend role focus", fullstack: "Full stack role focus", custom: "Custom role focus" };
export const rubricVersion = "v1";
export const rubrics: Record<Role, Criterion[]> = Object.fromEntries((Object.keys(roleFocus) as Role[]).map((role) => [role, [...common, { id: "role-focus", title: roleFocus[role], weight: 2, description: "Your self-reported experience for this role", evidence: "Owner response and optional evidence references", source: "self_reported" }]])) as Record<Role, Criterion[]>;
export const readinessMethodology = "Readiness score = sum(weight × level) / (3 × sum(weights)) × 100. Levels are 0–3. Imported inputs are workspace counts or presence checks; self-reported inputs are your answers. This is guidance, not a hiring prediction.";
export function scoreReadiness(inputs: Array<{ criterionId: string; level: number; source: string }>, criteria: Criterion[]) {
  const breakdown = inputs.map((input) => {
    const criterion = criteria.find((item) => item.id === input.criterionId);
    if (!criterion || input.level < 0 || input.level > 3) throw new Error("Invalid readiness input");
    return { criterionId: criterion.id, title: criterion.title, level: input.level, source: input.source, weight: criterion.weight, weightedPoints: criterion.weight * input.level };
  });
  const totalWeight = breakdown.reduce((sum, item) => sum + item.weight, 0);
  return { score: totalWeight ? Math.round((breakdown.reduce((sum, item) => sum + item.weightedPoints, 0) / (3 * totalWeight)) * 100) : 0, breakdown, methodology: readinessMethodology };
}
