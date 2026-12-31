import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Press } from '@/components/press';
import { Icon } from '@/design/primitives';
import { home } from '@/design/home-tokens';
import { paper } from '@/design/paper-tokens';
import { haptic } from '@/design/motion';
import { CloudGlyph, LocationGlyph, MoonGlyph, RainGlyph, SunGlyph } from './glyphs';
import { conditionOf } from '@/weather/rain';
import type { Forecast, Place } from '@/weather/types';

/** The weather row: the forecast when there is one, a prompt to pick a city when there is not. Never placeholder numbers. */
export function WeatherRow({ place, forecast, status, night, rainy }: { place: Place | null; forecast: Forecast | null; status: string; night: boolean; rainy: boolean }) {
  const open = () => { haptic.tap(); router.push('/weather-city'); };
  if (!place) {
    return (
      <Press accessibilityRole="button" accessibilityLabel="Add your city for the forecast" onPress={open} hitSlop={{ top: 4, bottom: 4 }} style={styles.cityButton}>
        <Icon n="pin" s={13} c={paper.color.icon} />
        <Text style={styles.cityButtonText}>Add your city for the forecast</Text>
      </Press>
    );
  }
  const cond = forecast ? conditionOf(forecast.current.code) : null;
  const size = home.layout.weatherIcon;
  return (
    <Press accessibilityRole="button" accessibilityLabel={forecast ? `${Math.round(forecast.current.tempC)} degrees in ${place.name}${rainy ? ', rain today' : ''}. Change city.` : `${place.name}, forecast ${status === 'error' ? 'unavailable' : 'loading'}. Change city.`}
      onPress={open} to={0.97} style={styles.weather}>
      {cond === 'rain' ? <RainGlyph size={size} /> : cond === 'cloud' ? <CloudGlyph size={size} /> : night ? <MoonGlyph size={size} /> : <SunGlyph size={size} />}
      {forecast
        ? <Text style={[home.type.temperature, { color: paper.color.textPrimary }]}>{Math.round(forecast.current.tempC)}°</Text>
        : <Text style={[home.type.location, { color: paper.color.textTertiary }]}>{status === 'error' ? 'Forecast unavailable' : 'Loading forecast'}</Text>}
      <View style={styles.place}>
        <LocationGlyph />
        <Text style={[home.type.location, { color: paper.color.textTertiary }]}>{place.name}</Text>
      </View>
    </Press>
  );
}

const styles = StyleSheet.create({
  weather: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 16, minHeight: 44 },
  cityButton: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', marginLeft: 16, minHeight: 38, paddingHorizontal: 13, borderRadius: paper.radius.full, backgroundColor: paper.color.surfaceChip },
  cityButtonText: { color: paper.color.textPrimary, fontSize: 13, fontWeight: '600' },
  place: { flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 6, marginTop: 4 },
});
