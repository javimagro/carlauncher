'use strict';

function forecast(temp = 20) {
    const times = [13, 14, 15, 16].map(hour => '2026-11-13T' + hour + ':00');
    const days = ['2026-11-13', '2026-11-14', '2026-11-15'];
    return Buffer.from(JSON.stringify({
        current: { time: times[0], temperature_2m: temp, apparent_temperature: temp - 1, weather_code: 1,
            is_day: 1, precipitation: 0, wind_speed_10m: 15, wind_direction_10m: 180 },
        hourly: { time: times, precipitation: [0, 0, 1, 0], precipitation_probability: [10, 5, 85, 10],
            temperature_2m: [temp, temp + 1, temp, temp - 1], weather_code: [1, 0, 63, 2], is_day: [1, 1, 1, 0] },
        daily: { time: days, weather_code: [0, 63, 71], temperature_2m_max: [24, 21, 17],
            temperature_2m_min: [18, 12, 8], sunrise: days.map(day => day + 'T08:03'),
            sunset: days.map(day => day + 'T17:56'), precipitation_sum: [0, 2, 5] }
    }));
}
const unit = (nameunit, level) => ({ properties: { nameunit,
    nationallevel: 'https://inspire.ec.europa.eu/codelist/AdministrativeHierarchyLevel/' + level }
});
const localities = (...features) => Buffer.from(JSON.stringify({ features }));
const locality = (name, level = '4thOrder') => name ? localities(unit(name, level)) : localities();

module.exports = { forecast, unit, localities, locality };
