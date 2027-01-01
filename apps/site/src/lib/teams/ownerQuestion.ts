export const ownerQuestion = (name: string) => ({
  title: `Make ${name} the owner?`,
  description: `We ask ${name} first. After they accept, the team's projects use their storage and their plan's limits, and you stay in the team.`,
  action: "Ask",
});
