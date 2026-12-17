export function ticketIds(rows) {
  return rows.filter(row => row.approved).map(row => row.id)
}
