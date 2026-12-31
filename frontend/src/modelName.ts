export function modelName(id: string) {
  return id.slice(id.indexOf('/') + 1)
}
