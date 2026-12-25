package no.stormfit.restcountdown

import android.app.PendingIntent
import android.content.Context
import android.content.pm.PackageManager
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val CHANNEL = "rest-countdown"
private const val TAG = "rest-countdown"
private const val ID = 295

/**
 * A silent, ongoing notification that counts down to the end of the rest (#295). Android draws the
 * countdown and removes the notification at the end, so both work while the app is asleep or closed.
 */
class RestCountdownModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("RestCountdown")

    Function("show") { endsAtMs: Double, title: String, channelName: String ->
      show(endsAtMs.toLong(), title, channelName)
    }

    Function("hide") {
      NotificationManagerCompat.from(context).cancel(TAG, ID)
    }
  }

  private fun show(endsAtMs: Long, title: String, channelName: String) {
    val manager = NotificationManagerCompat.from(context)
    val leftMs = endsAtMs - System.currentTimeMillis()
    if (leftMs <= 0) {
      manager.cancel(TAG, ID)
      return
    }
    // The alert at the end has its own channel with sound; this one never makes a sound.
    manager.createNotificationChannel(
      NotificationChannelCompat.Builder(CHANNEL, NotificationManagerCompat.IMPORTANCE_LOW)
        .setName(channelName)
        .setShowBadge(false)
        .build()
    )
    val notification = NotificationCompat.Builder(context, CHANNEL)
      .setSmallIcon(smallIcon())
      .setContentTitle(title)
      .setWhen(endsAtMs)
      .setShowWhen(true)
      .setUsesChronometer(true)
      .setChronometerCountDown(true)
      .setTimeoutAfter(leftMs)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setSilent(true)
      .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setContentIntent(openApp())
      .build()
    try {
      manager.notify(TAG, ID, notification)
    } catch (_: SecurityException) {
      // Notifications are not allowed: the countdown in the app is what matters.
    }
  }

  private fun openApp(): PendingIntent? =
    context.packageManager.getLaunchIntentForPackage(context.packageName)?.let {
      PendingIntent.getActivity(context, ID, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

  /** The icon expo-notifications is set up with in app.json, or the app's own icon. */
  private fun smallIcon(): Int {
    val info = context.packageManager.getApplicationInfo(context.packageName, PackageManager.GET_META_DATA)
    val icon = info.metaData?.getInt("expo.modules.notifications.default_notification_icon", 0) ?: 0
    return if (icon != 0) icon else info.icon
  }
}
