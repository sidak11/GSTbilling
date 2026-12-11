const pool = require('../config/db');
const { AppError, sendSuccess } = require('../utils/apiResponse');
const { requireString, optionalString } = require('../utils/validators');

/**
 * GET /api/categories
 */
const listCategories = async (req, res, next) => {
  try {
    const [rows] = await pool.query(`
      SELECT c.*, COUNT(p.id) AS product_count
        FROM categories c
        LEFT JOIN products p ON p.category_id = c.id
       GROUP BY c.id
       ORDER BY c.name ASC
    `);
    return sendSuccess(res, { categories: rows }, 'Categories fetched successfully');
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/categories/:id
 */
const getCategoryById = async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError('Invalid category ID', 400);
    }

    const [rows] = await pool.query('SELECT * FROM categories WHERE id = ? LIMIT 1', [id]);
    if (rows.length === 0) {
      throw new AppError('Category not found', 404);
    }

    return sendSuccess(res, { category: rows[0] }, 'Category fetched successfully');
  } catch (err) {
    return next(err);
  }
};

/**
 * POST /api/categories
 */
const createCategory = async (req, res, next) => {
  try {
    const name = requireString(req.body?.name, 'Category name', 100);
    const description = optionalString(req.body?.description, 255);

    const [result] = await pool.query(
      'INSERT INTO categories (name, description) VALUES (?, ?)',
      [name, description],
    );

    const [rows] = await pool.query(
      `SELECT c.*, 0 AS product_count
         FROM categories c
        WHERE c.id = ?
        LIMIT 1`,
      [result.insertId],
    );

    return sendSuccess(res, { category: rows[0] }, 'Category created successfully', 201);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return next(new AppError('A category with this name already exists', 409));
    }
    return next(err);
  }
};

/**
 * PUT /api/categories/:id
 */
const updateCategory = async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError('Invalid category ID', 400);
    }

    const [existing] = await pool.query('SELECT id FROM categories WHERE id = ? LIMIT 1', [id]);
    if (existing.length === 0) {
      throw new AppError('Category not found', 404);
    }

    const name = requireString(req.body?.name, 'Category name', 100);
    const description = optionalString(req.body?.description, 255);

    await pool.query('UPDATE categories SET name = ?, description = ? WHERE id = ?', [
      name,
      description,
      id,
    ]);

    const [rows] = await pool.query(
      `SELECT c.*, COUNT(p.id) AS product_count
         FROM categories c
         LEFT JOIN products p ON p.category_id = c.id
        WHERE c.id = ?
        GROUP BY c.id
        LIMIT 1`,
      [id],
    );

    return sendSuccess(res, { category: rows[0] }, 'Category updated successfully');
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return next(new AppError('A category with this name already exists', 409));
    }
    return next(err);
  }
};

/**
 * DELETE /api/categories/:id
 * Blocks deletion if any product belongs to this category.
 */
const deleteCategory = async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError('Invalid category ID', 400);
    }

    const [existing] = await pool.query('SELECT id, name FROM categories WHERE id = ? LIMIT 1', [id]);
    if (existing.length === 0) {
      throw new AppError('Category not found', 404);
    }

    const [prodRefs] = await pool.query(
      'SELECT COUNT(*) AS cnt FROM products WHERE category_id = ?',
      [id],
    );

    if (prodRefs[0].cnt > 0) {
      throw new AppError(
        `Cannot delete category "${existing[0].name}" because it has ${prodRefs[0].cnt} product(s).`,
        409,
      );
    }

    await pool.query('DELETE FROM categories WHERE id = ?', [id]);
    return sendSuccess(res, null, 'Category deleted successfully');
  } catch (err) {
    return next(err);
  }
};

module.exports = {
  listCategories,
  getCategoryById,
  createCategory,
  updateCategory,
  deleteCategory,
};
