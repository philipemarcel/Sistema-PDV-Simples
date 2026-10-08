import { getDatabase } from '../src/config/database.js';
import { ProductService } from '../src/services/productService.js';
try {
  const db = getDatabase();
  const ps = new ProductService(db);
  const ov = ps.getStockOverview();
  console.log('Overview succeeded!');
  console.log('Totais:', JSON.stringify(ov.totais));
  console.log('Categorias count:', ov.categorias.length);
  console.log('Produtos count:', ov.produtos.length);
} catch (e) {
  console.error('ERROR in getStockOverview:', e);
}
