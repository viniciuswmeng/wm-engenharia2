export const DISCIPLINAS_ART = {
  PE: "Projeto Estrutural", PR: "Projeto de Reforço", LT: "Laudo Técnico", EL: "Projeto Elétrico", PH: "Projeto Hidrossanitário",
  PA: "Projeto Arquitetônico", PF: "Projeto de Fundação", CT: "Consultoria", CB: "Compatibilização", PI: "Projeto de Interiores", GERAL: "Projeto (geral)",
};
export const nomeDisciplina = d => DISCIPLINAS_ART[d] || d;
