const { Pool } = require('pg');

// Configure your PostgreSQL connection here
const pool = new Pool({
	user: 'postgres', // change if needed
	host: 'localhost',
	database: 'osm_tlemcen', // change if needed
	password: '123projet', // change to your actual password
	port: 5432,
});

/**
 * Fetch OSM metadata for a segment (between two coordinates)
 * @param {number} lon1 - Longitude of start point
 * @param {number} lat1 - Latitude of start point
 * @param {number} lon2 - Longitude of end point
 * @param {number} lat2 - Latitude of end point
 * @returns {Promise<object>} - Nearest road segment metadata
 */
async function getSegmentMetadata(lon1, lat1, lon2, lat2) {
	// Midpoint for nearest search
	const midLon = (lon1 + lon2) / 2;
	const midLat = (lat1 + lat2) / 2;
	const sql = `
		SELECT
			osm_id,
			name,
			highway,
			surface,
			tags->'lanes' AS lanes,
			tags->'incline' AS incline,
			ST_AsText(way) AS geometry
		FROM planet_osm_line
		WHERE highway IS NOT NULL
			AND ST_DWithin(
				ST_Transform(way, 4326)::geography,
				ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography,
				50
			)
		ORDER BY ST_Distance(
				ST_Transform(way, 4326)::geography,
				ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography
			)
		LIMIT 1;
	`;
	const values = [midLon, midLat];
	const { rows } = await pool.query(sql, values);
	return rows[0] || null;
}

module.exports = {
	getSegmentMetadata,
	pool,
};
