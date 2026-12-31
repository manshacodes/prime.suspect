/** The places people can call from and to. The key is what the server stores. */
export type City = { id: string; name: string; lat: number; lng: number };

const list: [string, number, number][] = [
  ["Delhi", 28.61, 77.21], ["Mumbai", 19.08, 72.88], ["Bengaluru", 12.97, 77.59], ["Kolkata", 22.57, 88.36], ["Chennai", 13.08, 80.27],
  ["Hyderabad", 17.38, 78.48], ["Pune", 18.52, 73.86], ["Ahmedabad", 23.02, 72.57], ["Jaipur", 26.91, 75.79], ["Lucknow", 26.85, 80.95],
  ["Chandigarh", 30.73, 76.78], ["Guwahati", 26.14, 91.74], ["Kochi", 9.93, 76.27], ["Srinagar", 34.08, 74.8],
  ["London", 51.51, -0.13], ["Paris", 48.86, 2.35], ["Berlin", 52.52, 13.4], ["Dublin", 53.35, -6.26], ["Istanbul", 41.01, 28.98],
  ["Dubai", 25.2, 55.27], ["Riyadh", 24.71, 46.68], ["Doha", 25.29, 51.53], ["Kathmandu", 27.72, 85.32], ["Dhaka", 23.81, 90.41], ["Colombo", 6.93, 79.86],
  ["Singapore", 1.35, 103.82], ["Bangkok", 13.76, 100.5], ["Hong Kong", 22.32, 114.17], ["Tokyo", 35.68, 139.69], ["Seoul", 37.57, 126.98],
  ["Sydney", -33.87, 151.21], ["Melbourne", -37.81, 144.96], ["Auckland", -36.85, 174.76],
  ["Nairobi", -1.29, 36.82], ["Cape Town", -33.92, 18.42], ["Lagos", 6.52, 3.38], ["Cairo", 30.04, 31.24],
  ["New York", 40.71, -74.01], ["Toronto", 43.65, -79.38], ["Chicago", 41.88, -87.63], ["San Francisco", 37.77, -122.42], ["Seattle", 47.61, -122.33],
  ["Mexico City", 19.43, -99.13], ["Sao Paulo", -23.55, -46.63],
];
export const CITIES: City[] = list.map(([name, lat, lng]) => ({ id: name.toLowerCase().replaceAll(" ", "-"), name, lat, lng }));
export const cityOf = (id: string) => CITIES.find((c) => c.id === id) ?? CITIES[0];
