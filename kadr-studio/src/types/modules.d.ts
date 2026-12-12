declare module 'sql.js' {
  export type Database = any
  const initSqlJs: (config?: { locateFile?: (file: string) => string; wasmBinary?: ArrayBuffer | Uint8Array }) => Promise<any>
  export default initSqlJs
}
declare module 'ffprobe-static' {
  const ffprobe: { path: string }
  export default ffprobe
}
