export interface CropPreset {
  name: string;
  cycleDays: number;
  defaultUnit: string;
}

export const CULTURA_PRESETS: CropPreset[] = [
  { name: 'Alface Americana', cycleDays: 42, defaultUnit: 'Mudas' },
  { name: 'Alface Crespa', cycleDays: 40, defaultUnit: 'Mudas' },
  { name: 'Alface Crespa Roxa', cycleDays: 42, defaultUnit: 'Mudas' },
  { name: 'Alface Lisa', cycleDays: 40, defaultUnit: 'Mudas' },
  { name: 'Alface Mimosa', cycleDays: 38, defaultUnit: 'Mudas' },
  { name: 'Rúcula', cycleDays: 30, defaultUnit: 'Sementes' },
  { name: 'Almeirão', cycleDays: 50, defaultUnit: 'Mudas' },
  { name: 'Chicória', cycleDays: 55, defaultUnit: 'Mudas' },
  { name: 'Cenoura', cycleDays: 85, defaultUnit: 'Sementes' },
  { name: 'Beterraba', cycleDays: 70, defaultUnit: 'Sementes' },
  { name: 'Rabanete', cycleDays: 28, defaultUnit: 'Sementes' },
  { name: 'Brócolis', cycleDays: 80, defaultUnit: 'Mudas' },
  { name: 'Couve-flor', cycleDays: 85, defaultUnit: 'Mudas' },
  { name: 'Repolho', cycleDays: 90, defaultUnit: 'Mudas' },
  { name: 'Repolho Roxo', cycleDays: 95, defaultUnit: 'Mudas' },
  { name: 'Couve', cycleDays: 60, defaultUnit: 'Mudas' },
  { name: 'Salsinha', cycleDays: 60, defaultUnit: 'Mudas' },
  { name: 'Cebolinha', cycleDays: 50, defaultUnit: 'Mudas' },
  { name: 'Quiabo', cycleDays: 65, defaultUnit: 'Sementes' },
  { name: 'Abobrinha Italiana', cycleDays: 50, defaultUnit: 'Sementes' },
  { name: 'Mandioca', cycleDays: 270, defaultUnit: 'Manivas' },
  { name: 'Alho-poró', cycleDays: 110, defaultUnit: 'Mudas' },
  { name: 'Berinjela', cycleDays: 90, defaultUnit: 'Mudas' },
  { name: 'Jiló', cycleDays: 90, defaultUnit: 'Mudas' },
  { name: 'Morango', cycleDays: 75, defaultUnit: 'Mudas' },
  { name: 'Vagem', cycleDays: 60, defaultUnit: 'Sementes' },
  { name: 'Café', cycleDays: 365, defaultUnit: 'Mudas' },
];

export const TIPO_LOCAL_PRESETS = ['Canteiro', 'Cova', 'Leira', 'Rua', 'Replantio'];

export const QUANTIDADE_PRESETS = [
  '100% do canteiro',
  'Metade do canteiro',
  '1 bandeja',
  '2 bandejas',
  'Mudas',
  'Sementes',
  'Manivas',
];

export const PROCEDENCIA_PRESETS = [
  'Mudas Ribeiro',
  'Mult Variedades Andirá',
  'Rural Agrícola - Bandeirantes',
  'Sakata Londrina',
  'Própria',
  'HidroCeres',
  'Isla',
];

export const RESPONSAVEL_PRESETS = [
  'Rone',
  'Sebastião',
  'Mayara',
  'Rone e Sebastião',
];

export const INSUMO_CATEGORIES = [
  'Adubo / Fertilizante',
  'Sementes',
  'Mudas',
  'Defensivo / Biológico',
  'Substrato / Composto',
  'Irrigação / Material',
  'Embalagem',
  'Outros',
];

export const TRATO_CATEGORIES = [
  'Adubação de Cobertura',
  'Adubação de Base',
  'Controle Biológico',
  'Pulverização Foliar',
  'Capina / Limpeza',
  'Cobertura Morta',
  'Irrigação / Fertirrigação',
  'Poda / Desbrota',
];

export const UNIDADES_PRESETS = [
  'kg',
  'g',
  'L',
  'mL',
  'un',
  'saco',
  'bandeja',
  'maço',
  'cx',
];

export const APLICACAO_CATEGORIES = [
  'Pulverização Foliar',
  'No Solo / Canteiro',
  'Fertirrigação',
  'Controle Biológico',
  'Tratamento de Sementes',
  'Drench / Colo',
];

export const DESTINO_COLHEITA_PRESETS = [
  'Venda Direta / Feira',
  'Mercado / Supermercado',
  'PNAE / PAA / Cooperativa',
  'Restaurante / Hortifruti',
  'Consumo Próprio',
  'Doação',
  'Perda / Composto',
];

