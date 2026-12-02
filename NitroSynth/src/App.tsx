import { Platform } from 'nitro-ui-core'
import { createBottomTabNavigator, NavigationContainer } from 'nitro-ui-navigation'
import { Appearance } from 'nitro-ui-renderer'
import exploreIcon from './assets/icons/explore.svg'
import homeIcon from './assets/icons/home.svg'
import { BenchmarksScreen } from './screens/BenchmarksScreen'
import { BridgeScreen } from './screens/BridgeScreen'
import { StudioScreen } from './screens/StudioScreen'

// Lock studio dark mode so iOS 27 Liquid Glass tab bar & hardware faceplate blend seamlessly
Appearance.setColorScheme('dark')

const Tab = createBottomTabNavigator()

export function App() {
  return (
    <NavigationContainer>
      <Tab.Navigator initialRouteName="JUNO-60">
        <Tab.Screen
          name="JUNO-60"
          component={StudioScreen}
          options={{
            tabBarIcon: Platform.select({
              ios: { sfSymbol: 'pianokeys' },
              android: homeIcon,
            }),
          }}
        />
        <Tab.Screen
          name="Benchmarks"
          component={BenchmarksScreen}
          options={{
            tabBarIcon: Platform.select({
              ios: { sfSymbol: 'gauge.with.dots.needle.67percent' },
              android: exploreIcon,
            }),
          }}
        />
        <Tab.Screen
          name="Runtime"
          component={BridgeScreen}
          options={{
            tabBarIcon: Platform.select({
              ios: { sfSymbol: 'cpu' },
              android: exploreIcon,
            }),
          }}
        />
      </Tab.Navigator>
    </NavigationContainer>
  )
}
