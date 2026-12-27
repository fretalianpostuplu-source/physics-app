export type RelationOp = '=' | '<' | '>' | '≤' | '≥' | '≈' | '≠';

export type MathNodeType =
  | 'symbol'
  | 'operator'
  | 'fraction'
  | 'root'
  | 'parens'
  | 'func'
  | 'diff'
  | 'integral'
  | 'sum'
  | 'limit'
  | 'vec'
  | 'group';

export interface MathSymbolNode {
  id: string;
  type: 'symbol';
  base: string;
  prefix?: string;
  sub?: MathNode[];
  sup?: MathNode[];
  vector?: boolean;
  abs?: boolean;
}

export interface MathOperatorNode {
  id: string;
  type: 'operator';
  value: '+' | '-' | '±' | '·' | '×' | RelationOp;
}

export interface MathFractionNode {
  id: string;
  type: 'fraction';
  num: MathNode[];
  den: MathNode[];
  sup?: MathNode[];
}

export interface MathRootNode {
  id: string;
  type: 'root';
  index?: MathNode[];
  content: MathNode[];
  sup?: MathNode[];
}

export interface MathParensNode {
  id: string;
  type: 'parens';
  kind: 'round' | 'square' | 'abs';
  content: MathNode[];
  sub?: MathNode[];
  sup?: MathNode[];
}

export interface MathFuncNode {
  id: string;
  type: 'func';
  name: string;
  base?: MathNode[];
  arg: MathNode[];
  sup?: MathNode[];
}

export interface MathVecNode {
  id: string;
  type: 'vec';
  content: MathNode[];
  sub?: MathNode[];
  sup?: MathNode[];
}

export interface MathGroupNode {
  id: string;
  type: 'group';
  content: MathNode[];
  sub?: MathNode[];
  sup?: MathNode[];
}

export interface MathDiffNode {
  id: string;
  type: 'diff';
  target: MathNode[];
  variable?: MathNode[];
}

export interface MathIntegralNode {
  id: string;
  type: 'integral';
  target: MathNode[];
  variable?: MathNode[];
}

export interface MathSumNode {
  id: string;
  type: 'sum';
  top: MathNode[];
  fromVar: MathNode[];
  fromVal: MathNode[];
  target: MathNode[];
  symbol?: '=' | '→';
}

export interface MathLimitNode {
  id: string;
  type: 'limit';
  variable: MathNode[];
  to: MathNode[];
  target: MathNode[];
}

export type MathNode =
  | MathSymbolNode
  | MathOperatorNode
  | MathFractionNode
  | MathRootNode
  | MathParensNode
  | MathFuncNode
  | MathVecNode
  | MathGroupNode
  | MathDiffNode
  | MathIntegralNode
  | MathSumNode
  | MathLimitNode;

export interface Folder {
  id: string;
  parentId: string | null;
  name: string;
  icon: string;
  order: number;
}

export interface FormulaVariable {
  tileKey: string;
  node: MathNode;
  description: string;
  unit: string;
  isManual?: boolean;
}

export interface Formula {
  id: string;
  folderId: string;
  title: string;
  lhs: MathNode[];
  rhsParts: MathNode[][];
  relations?: RelationOp[];
  variables: FormulaVariable[];
  hiddenVariables?: string[];
  enabled: boolean;
  masteryCount: number;
  totalAttempts: number;
  correctAttempts: number;
  notes?: string;
  pdfRef?: {
    fileName?: string;
    page?: number;
  };
}

export interface PhysicsSymbol {
  id: string;
  tileKey: string;
  node: MathNode;
  defaultDescription: string;
  defaultUnit: string;
  category: string;
}

export interface AppSettings {
  id: 'main';
  theme: 'light' | 'dark';
  trainingMode: 'classic' | 'reverse' | 'mixed';
  requiredCorrectCount: number;
  repeatInterval: number;
  showVariableNames: boolean;
}
