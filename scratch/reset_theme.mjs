import { CustomizationService } from '../src/services/customizationService.js';

try {
  const service = new CustomizationService();
  console.log('Resetting DB theme to default (Phystems)...');
  const res = service.resetToDefault();
  console.log('Result:', res.storeName, res.logoUrl);
  const current = service.getThemeConfig();
  console.log('Current storeName:', current.storeName, 'primary:', current.colors.primary, 'logo:', current.logoUrl);
} catch (err) {
  console.error('ERROR resetting theme:', err);
} finally {
  process.exit(0);
}
