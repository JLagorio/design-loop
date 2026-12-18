// Static evidence for comparing implementations. Only locations and detector
// guidance leave the scanner, never source fragments or user-entered values.
export type Site={file:string,line:number}
export type Peer={
  rule:string
  sites:Site[]
  observation:string
  check:string
  exception:string
}
