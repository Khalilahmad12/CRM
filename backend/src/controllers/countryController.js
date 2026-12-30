import {
  createCountry,
  deleteCountry,
  listCountries,
  updateCountry,
} from '../services/countryService.js';
import { searchCountryCatalog } from '../config/countryCatalog.js';
import { validateCountryInput } from '../validators/taxonomyValidator.js';

export async function handleListCountries(req, res, next) {
  try {
    const countries = await listCountries({ search: req.query.search });
    res.json({ ok: true, count: countries.length, data: countries });
  } catch (error) {
    next(error);
  }
}

export async function handleGetCountryCatalog(req, res, next) {
  try {
    const countries = searchCountryCatalog(req.query.search || '');
    res.json({ ok: true, count: countries.length, data: countries });
  } catch (error) {
    next(error);
  }
}

export async function handleCreateCountry(req, res, next) {
  try {
    const validation = validateCountryInput(req.body);
    if (!validation.valid) {
      return res.status(400).json({
        ok: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: validation.errors.join(' '),
          details: validation.errors,
        },
      });
    }
    const country = await createCountry(validation.data);
    return res.status(201).json({ ok: true, data: country });
  } catch (error) {
    return next(error);
  }
}

export async function handleUpdateCountry(req, res, next) {
  try {
    const validation = validateCountryInput(req.body, { partial: true });
    if (!validation.valid) {
      return res.status(400).json({
        ok: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: validation.errors.join(' '),
          details: validation.errors,
        },
      });
    }
    const country = await updateCountry(req.params.id, validation.data);
    return res.json({ ok: true, data: country });
  } catch (error) {
    return next(error);
  }
}

export async function handleDeleteCountry(req, res, next) {
  try {
    const reassignTo = String(req.query.reassignTo || req.body?.reassignTo || '').trim();
    const result = await deleteCountry(req.params.id, { reassignTo });
    return res.json({
      ok: true,
      data: result.removed,
      reassignedCount: result.reassignedCount,
    });
  } catch (error) {
    return next(error);
  }
}
