/** Wikipedia geosearch includes towns, roads and other non-destinations. */
export function isVisitablePlace(title: string, description?: string): boolean {
  const text = `${title} ${description ?? ""}`.toLowerCase();
  const excluded = /\b(city|town|suburb|municipality|district|province|village|settlement|ward|electoral|constituency|residential area|administrative|school|university|hospital|airport|railway station|railroad|motorway|highway|road|street|skyscraper|office building|cemetery)\b/;
  const destination = /\b(restaurant|cafe|café|coffee shop|bar|pub|brewery|winery|wine estate|theatre|theater|cinema|concert hall|music venue|nightclub|stadium|arena|museum|gallery|art centre|art center|amusement park|theme park|aquarium|zoo|botanical garden|nature reserve|national park|park|garden|beach|waterfall|falls|viewpoint|monument|landmark|historic site|heritage site|tourist attraction|shopping mall|market|casino|resort|hotel|entertainment|recreation|cultural centre|cultural center)\b/;
  return !excluded.test(text) && destination.test(text);
}
