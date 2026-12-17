// Use the same loss signal for a trial and its ranking, including authored workflows.
export const destructiveAction=(workflow:string)=>/\b(remove|delete|purge|discard|revoke|destroy|erase|overwrite)\b/i
  .test(workflow.replace(/([a-z])([A-Z])/g,'$1 $2').replaceAll('_',' '))
