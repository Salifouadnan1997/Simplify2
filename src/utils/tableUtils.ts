import { saveAs } from 'file-saver';
import { buildXlsxBuffer } from '../lib/excelWorkbook';

function evaluateSafeArithmeticExpression(rawExpr: string): number {
  const expr = String(rawExpr || '').trim();
  if (!expr || expr.length > 1000) return NaN;
  if (!/^[0-9.+\-*/()\s]+$/.test(expr)) return NaN;

  let pos = 0;
  const maxDepth = 64;

  const skipWs = () => {
    while (pos < expr.length && /\s/.test(expr[pos])) pos++;
  };

  const parseNumber = (): number => {
    skipWs();
    const start = pos;
    let seenDot = false;
    while (pos < expr.length) {
      const ch = expr[pos];
      if (ch >= '0' && ch <= '9') {
        pos++;
      } else if (ch === '.' && !seenDot) {
        seenDot = true;
        pos++;
      } else {
        break;
      }
    }
    if (pos === start) return NaN;
    const num = Number(expr.slice(start, pos));
    return Number.isFinite(num) ? num : NaN;
  };

  const parseExpression = (depth: number): number => {
    if (depth > maxDepth) return NaN;
    let left = parseTerm(depth + 1);
    if (Number.isNaN(left)) return NaN;
    while (true) {
      skipWs();
      const op = expr[pos];
      if (op !== '+' && op !== '-') break;
      pos++;
      const right = parseTerm(depth + 1);
      if (Number.isNaN(right)) return NaN;
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (depth: number): number => {
    if (depth > maxDepth) return NaN;
    let left = parsePower(depth + 1);
    if (Number.isNaN(left)) return NaN;
    while (true) {
      skipWs();
      const op = expr[pos];
      if (op !== '*' && op !== '/') break;
      if (op === '*' && expr[pos + 1] === '*') break;
      pos++;
      const right = parsePower(depth + 1);
      if (Number.isNaN(right)) return NaN;
      if (op === '/') {
        if (right === 0) return NaN;
        left = left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  };

  const parsePower = (depth: number): number => {
    if (depth > maxDepth) return NaN;
    const base = parseUnary(depth + 1);
    if (Number.isNaN(base)) return NaN;
    skipWs();
    if (expr[pos] === '*' && expr[pos + 1] === '*') {
      pos += 2;
      const exp = parsePower(depth + 1);
      if (Number.isNaN(exp)) return NaN;
      const res = Math.pow(base, exp);
      return Number.isFinite(res) ? res : NaN;
    }
    return base;
  };

  const parseUnary = (depth: number): number => {
    if (depth > maxDepth) return NaN;
    skipWs();
    if (expr[pos] === '+') {
      pos++;
      return parseUnary(depth + 1);
    }
    if (expr[pos] === '-') {
      pos++;
      const v = parseUnary(depth + 1);
      return Number.isNaN(v) ? NaN : -v;
    }
    return parsePrimary(depth + 1);
  };

  const parsePrimary = (depth: number): number => {
    if (depth > maxDepth) return NaN;
    skipWs();
    if (expr[pos] === '(') {
      pos++;
      const val = parseExpression(depth + 1);
      skipWs();
      if (expr[pos] !== ')') return NaN;
      pos++;
      return val;
    }
    return parseNumber();
  };

  const result = parseExpression(0);
  skipWs();
  if (pos !== expr.length || !Number.isFinite(result)) return NaN;
  return result;
}
export function colStrToIdx(colStr: string): number {
  let idx = 0;
  for (let i = 0; i < colStr.length; i++) {
    idx = idx * 26 + (colStr.charCodeAt(i) - 64);
  }
  return idx - 1;
}

export function idxToColStr(idx: number): string {
  let name = "";
  let n = idx + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

export function parseCellNumericValue(
  val: string | number | undefined,
  allRows: string[][],
  visited: Set<string> = new Set()
): number {
  if (val === undefined || val === null || val === "") return 0;
  if (typeof val === "number") return isNaN(val) ? 0 : val;
  
  const str = String(val).trim();
  
  if (str.startsWith("=")) {
    const evalRes = evaluateCell(str, allRows, visited);
    const parsed = parseFloat(String(evalRes).replace(",", "."));
    return isNaN(parsed) ? 0 : parsed;
  }

  if (str.endsWith("%")) {
    const num = parseFloat(str.replace("%", "").replace(",", "."));
    return isNaN(num) ? 0 : num / 100;
  }

  let cleaned = str
    .replace(/\s+/g, "")
    .replace(/[^0-9.,\-+]/g, "");

  if (cleaned.includes(".") && cleaned.includes(",")) {
    if (cleaned.indexOf(".") < cleaned.indexOf(",")) {
      cleaned = cleaned.replace(/\./g, "").replace(",", ".");
    } else {
      cleaned = cleaned.replace(/,/g, "");
    }
  } else if (cleaned.includes(",")) {
    cleaned = cleaned.replace(",", ".");
  }

  const result = parseFloat(cleaned);
  return isNaN(result) ? 0 : result;
}

export function getCellValuesFromRangeOrList(
  argStr: string,
  allRows: string[][],
  visited: Set<string>
): { values: number[]; strings: string[] } {
  const values: number[] = [];
  const strings: string[] = [];
  
  const parts = argStr.split(/[,;]/);

  for (const part of parts) {
    const token = part.trim();
    if (!token) continue;

    const rangeMatch = token.match(/^([A-Z]+)([0-9]+):([A-Z]+)([0-9]+)$/i);
    if (rangeMatch) {
      const startColStr = rangeMatch[1].toUpperCase();
      const startRow = parseInt(rangeMatch[2]);
      const endColStr = rangeMatch[3].toUpperCase();
      const endRow = parseInt(rangeMatch[4]);

      const startColCode = colStrToIdx(startColStr);
      const endColCode = colStrToIdx(endColStr);

      const minCol = Math.min(startColCode, endColCode);
      const maxCol = Math.max(startColCode, endColCode);
      const minRow = Math.min(startRow, endRow);
      const maxRow = Math.max(startRow, endRow);

      for (let c = minCol; c <= maxCol; c++) {
        for (let r = minRow; r <= maxRow; r++) {
          const colName = idxToColStr(c);
          const cellRef = `${colName}${r}`;

          if (!visited.has(cellRef)) {
            const rowIdx = r - 1;
            if (allRows[rowIdx] && allRows[rowIdx][c] !== undefined) {
              const rawVal = allRows[rowIdx][c];
              strings.push(String(rawVal || ""));
              const newVisited = new Set(visited);
              newVisited.add(cellRef);
              values.push(parseCellNumericValue(rawVal, allRows, newVisited));
            } else {
              values.push(0);
              strings.push("");
            }
          }
        }
      }
    } else {
      const cellMatch = token.match(/^([A-Z]+)([0-9]+)$/i);
      if (cellMatch) {
        const colStr = cellMatch[1].toUpperCase();
        const r = parseInt(cellMatch[2]);
        const c = colStrToIdx(colStr);
        const cellRef = `${colStr}${r}`;

        if (!visited.has(cellRef)) {
          const rowIdx = r - 1;
          if (allRows[rowIdx] && allRows[rowIdx][c] !== undefined) {
            const rawVal = allRows[rowIdx][c];
            strings.push(String(rawVal || ""));
            const newVisited = new Set(visited);
            newVisited.add(cellRef);
            values.push(parseCellNumericValue(rawVal, allRows, newVisited));
          } else {
            values.push(0);
            strings.push("");
          }
        }
      } else {
        const parsed = parseFloat(token.replace(",", "."));
        if (!isNaN(parsed)) {
          values.push(parsed);
          strings.push(token);
        }
      }
    }
  }

  return { values, strings };
}

export function evaluateCell(value: string, allRows: string[][], visited = new Set<string>()): string {
  if (!value || typeof value !== "string" || !value.startsWith("=")) {
    return value || "";
  }

  try {
    const expr = value.substring(1).trim();
    if (!expr) return "";

    const upperExpr = expr.toUpperCase();

    const funcMatch = upperExpr.match(/^(SOMME|SUM|MOYENNE|AVERAGE|PRODUIT|PRODUCT|MAX|MIN|NB|COUNT|COUNTIF|NB\.SI|ARRONDI|ROUND)\s*\((.*)\)$/i);

    if (funcMatch) {
      const funcName = funcMatch[1].toUpperCase();
      const innerArgs = funcMatch[2].trim();

      if (funcName === "COUNTIF" || funcName === "NB.SI") {
        const parts = innerArgs.split(/[,;]/);
        if (parts.length >= 2) {
          const rangeStr = parts[0].trim();
          const target = parts[1].trim().replace(/["']/g, "").toUpperCase();
          const { strings } = getCellValuesFromRangeOrList(rangeStr, allRows, visited);
          const count = strings.filter(s => s.trim().toUpperCase() === target).length;
          return count.toString();
        }
      }

      if (funcName === "ARRONDI" || funcName === "ROUND") {
        const parts = innerArgs.split(/[,;]/);
        if (parts.length >= 2) {
          const valExpr = parts[0].trim();
          const decimals = parseInt(parts[1].trim()) || 0;
          const val = parseFloat(evaluateCell("=" + valExpr, allRows, visited));
          if (!isNaN(val)) {
            return val.toFixed(decimals);
          }
        }
      }

      const { values } = getCellValuesFromRangeOrList(innerArgs, allRows, visited);

      if (funcName === "SOMME" || funcName === "SUM") {
        const sum = values.reduce((a, b) => a + b, 0);
        return Number.isInteger(sum) ? sum.toString() : sum.toFixed(2);
      }

      if (funcName === "MOYENNE" || funcName === "AVERAGE") {
        if (values.length === 0) return "0";
        const sum = values.reduce((a, b) => a + b, 0);
        const avg = sum / values.length;
        return Number.isInteger(avg) ? avg.toString() : avg.toFixed(2);
      }

      if (funcName === "PRODUIT" || funcName === "PRODUCT") {
        if (values.length === 0) return "0";
        const prod = values.reduce((a, b) => a * b, 1);
        return Number.isInteger(prod) ? prod.toString() : prod.toFixed(2);
      }

      if (funcName === "MAX") {
        if (values.length === 0) return "0";
        const max = Math.max(...values);
        return Number.isInteger(max) ? max.toString() : max.toFixed(2);
      }

      if (funcName === "MIN") {
        if (values.length === 0) return "0";
        const min = Math.min(...values);
        return Number.isInteger(min) ? min.toString() : min.toFixed(2);
      }

      if (funcName === "NB" || funcName === "COUNT") {
        return values.filter(v => typeof v === "number" && !isNaN(v)).length.toString();
      }
    }

    let processedExpr = expr.replace(/(SOMME|SUM|MOYENNE|AVERAGE|PRODUIT|PRODUCT|MAX|MIN|NB|COUNT)\s*\(([^)]+)\)/gi, (m) => {
      return evaluateCell("=" + m, allRows, visited);
    });

    processedExpr = processedExpr.replace(/\b([A-Z]+)([0-9]+)\b/gi, (match, colStr, rowStr) => {
      const colIdx = colStrToIdx(colStr.toUpperCase());
      const rowIdx = parseInt(rowStr) - 1;
      const cellRef = `${colStr.toUpperCase()}${rowStr}`;

      if (visited.has(cellRef)) return "0";

      if (allRows[rowIdx] && allRows[rowIdx][colIdx] !== undefined) {
        const rawVal = allRows[rowIdx][colIdx];
        const newVisited = new Set(visited);
        newVisited.add(cellRef);
        return parseCellNumericValue(rawVal, allRows, newVisited).toString();
      }
      return "0";
    });

    processedExpr = processedExpr.replace(/([0-9.]+)\s*%/g, (m, p1) => {
      return (parseFloat(p1) / 100).toString();
    });

    const safeExpr = processedExpr.replace(/\^/g, "**").replace(/,/g, ".");

    if (/^[0-9.+\-*/()\s]+$/.test(safeExpr)) {
      const result = evaluateSafeArithmeticExpression(safeExpr);
      if (typeof result === "number" && !isNaN(result) && isFinite(result)) {
        return Number.isInteger(result) ? result.toString() : result.toFixed(2);
      }
      return "0";
    }

    return "0";
  } catch (err) {
    return "#ERREUR!";
  }
}

export function evaluateTableCellDisplay(
  cell: string | undefined,
  rIdx: number,
  cIdx: number,
  allRows: string[][]
): string {
  if (!cell || typeof cell !== "string") return "";

  const trimmed = cell.trim();

  if (trimmed.startsWith("=")) {
    return evaluateCell(trimmed, allRows);
  }

  const lower = trimmed.toLowerCase();
  const isTotalKeyword = lower.includes("total") || lower.includes("totaux") || lower.includes("moyenne");

  if (isTotalKeyword) {
    let precedingSum = 0;
    let countNumbers = 0;

    for (let r = 0; r < rIdx; r++) {
      const row0 = String(allRows[r]?.[0] || "").toLowerCase().trim();
      if (r > 0 && (row0.includes("total") || row0.includes("totaux") || row0.startsWith("=somme") || row0.startsWith("=moyenne"))) {
        break;
      }
      const val = allRows[r]?.[cIdx];
      if (val !== undefined && val !== null && val !== "") {
        const num = parseCellNumericValue(val, allRows);
        const strVal = String(val).trim();
        if (strVal !== "" && !isNaN(num)) {
          precedingSum += num;
          countNumbers++;
        }
      }
    }

    if (countNumbers > 0) {
      if (lower.includes("moyenne")) {
        const avg = precedingSum / countNumbers;
        return Number.isInteger(avg) ? avg.toString() : avg.toFixed(2);
      } else {
        return Number.isInteger(precedingSum) ? precedingSum.toString() : precedingSum.toFixed(2);
      }
    }
  }

  return cell;
}

export function buildTotalOrAverageRow(
  headers: string[],
  rows: string[][],
  formulaType: "SOMME" | "MOYENNE" = "SOMME",
  forceAllCols = false
): { newRows: string[][]; totalRowIndex: number } {
  let firstTotalIdx = -1;
  for (let r = rows.length - 1; r >= 0; r--) {
    const firstCell = String(rows[r][0] || "").toLowerCase().trim();
    const isTotalRow =
      firstCell.includes("total général") ||
      firstCell.includes("moyenne générale") ||
      firstCell === "total" ||
      firstCell === "totaux" ||
      firstCell === "moyenne" ||
      firstCell.startsWith("=somme(a1:") ||
      firstCell.startsWith("=moyenne(a1:") ||
      (r === rows.length - 1 && (
        firstCell.includes("total") ||
        firstCell.includes("totaux") ||
        firstCell.includes("moyenne") ||
        firstCell.startsWith("=somme") ||
        firstCell.startsWith("=moyenne")
      ));

    if (isTotalRow) {
      firstTotalIdx = r;
      break;
    }
  }

  const dataRows = firstTotalIdx !== -1 ? rows.slice(0, firstTotalIdx) : [...rows];
  const dataRowsCount = dataRows.length;

  let col0IsNumeric = true;
  let nonCount = 0;

  for (let r = 0; r < dataRowsCount; r++) {
    const val = String(dataRows[r][0] || "").trim();
    if (val !== "") {
      nonCount++;
      const cleaned = val.replace(/\s+/g, "").replace(/[^0-9.,\-+]/g, "");
      const num = parseFloat(cleaned.replace(",", "."));
      if ((isNaN(num) && !val.startsWith("=")) || cleaned === "") {
        col0IsNumeric = false;
        break;
      }
    }
  }

  if (nonCount === 0) {
    col0IsNumeric = false;
  }

  const label = formulaType === "MOYENNE" ? "Moyenne Générale" : "Total Général";

  const totalRow = headers.map((_, cIdx) => {
    if (cIdx === 0 && !col0IsNumeric && !forceAllCols) {
      return label;
    }
    const colLetter = idxToColStr(cIdx);
    return `=${formulaType}(${colLetter}1:${colLetter}${dataRowsCount})`;
  });

  const newRows = [...dataRows, totalRow];
  return { newRows, totalRowIndex: dataRowsCount };
}

export async function exportTableToCSV(headers: string[], rows: string[][], filename = "tableau_donnees") {
  const allRows = [];
  allRows.push(headers);
  
  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    const row = rows[rIdx];
    const formattedRow = row.map((cell, cIdx) => {
      return evaluateTableCellDisplay(cell, rIdx, cIdx, rows);
    });
    allRows.push(formattedRow);
  }
  
  try {
    const excelBuffer = await buildXlsxBuffer([
      {
        name: "Donnees",
        rows: allRows,
        autoColumnWidth: true,
      },
    ]);
    const blob = new Blob([excelBuffer as BlobPart], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    const finalFilename = filename.endsWith(".csv")
      ? filename.replace(".csv", ".xlsx")
      : filename.endsWith(".xlsx")
      ? filename
      : `${filename}.xlsx`;

    saveAs(blob, finalFilename);
  } catch (err) {
    console.error("Erreur lors de l'exportation Excel", err);
  }
}

export interface CellValidationResult {
  isTotal: boolean;
  isValid: boolean;
  expectedSum: number;
  cellVal: number;
  hasPrecedingNumbers: boolean;
}

export function validateTableCell(
  cellValue: string | undefined,
  rIdx: number,
  cIdx: number,
  allRows: string[][]
): CellValidationResult {
  const defaultResult: CellValidationResult = {
    isTotal: false,
    isValid: true,
    expectedSum: 0,
    cellVal: 0,
    hasPrecedingNumbers: false,
  };

  if (rIdx === 0) return defaultResult;

  const rawVal = cellValue || "";
  const rowFirstCell = (allRows[rIdx]?.[0] || "").toLowerCase().trim();
  const isTotalRow =
    rowFirstCell.includes("total") ||
    rowFirstCell.includes("totaux") ||
    rowFirstCell.includes("somme") ||
    rowFirstCell.includes("moyenne");

  const isFormula = rawVal.trim().startsWith("=");

  if (!isTotalRow && !isFormula) {
    return defaultResult;
  }

  let precedingSum = 0;
  let countNumbers = 0;

  for (let r = 0; r < rIdx; r++) {
    const row0 = String(allRows[r]?.[0] || "").toLowerCase().trim();
    if (r > 0 && (row0.includes("total") || row0.includes("totaux") || row0.startsWith("=somme") || row0.startsWith("=moyenne"))) {
      break;
    }
    const valAbove = allRows[r]?.[cIdx];
    if (valAbove !== undefined && valAbove !== null && valAbove !== "") {
      const num = parseCellNumericValue(valAbove, allRows);
      const strVal = String(valAbove).trim();
      if (strVal !== "" && !isNaN(num)) {
        precedingSum += num;
        countNumbers++;
      }
    }
  }

  const cellVal = parseCellNumericValue(rawVal, allRows);
  const isValid = countNumbers > 0 ? Math.abs(cellVal - precedingSum) < 0.01 : true;

  return {
    isTotal: true,
    isValid,
    expectedSum: precedingSum,
    cellVal,
    hasPrecedingNumbers: countNumbers > 0,
  };
}
