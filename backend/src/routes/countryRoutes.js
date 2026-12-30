import { Router } from 'express';
import {
  handleCreateCountry,
  handleDeleteCountry,
  handleGetCountryCatalog,
  handleListCountries,
  handleUpdateCountry,
} from '../controllers/countryController.js';

const router = Router();

router.get('/', handleListCountries);
router.get('/catalog', handleGetCountryCatalog);
router.post('/', handleCreateCountry);
router.put('/:id', handleUpdateCountry);
router.delete('/:id', handleDeleteCountry);

export default router;
