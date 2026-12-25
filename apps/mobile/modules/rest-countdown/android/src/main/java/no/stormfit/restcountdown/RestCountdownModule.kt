package no.stormfit.restcountdown

import android.app.PendingIntent
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.SystemClock
import android.view.View
import android.widget.RemoteViews
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val CHANNEL = "rest-countdown-lock-screen"

/** The first channel had low importance, which Android hides on the lock screen. A channel cannot be raised later. */
private const val OLD_CHANNEL = "rest-countdown"
private const val TAG = "rest-countdown"
private const val ID = 295

/** Longest side of the picture in pixels. Android refuses notifications that carry too much. */
private const val PICTURE_PX = 256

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
      show(endsAtMs.toLong(), title, channelName, null)
    }

    // Newer than `show`, whose arguments older versions of the app's JavaScript rely on (#356).
    Function("showExercise") { endsAtMs: Double, title: String, channelName: String, picture: String? ->
      val endsAt = endsAtMs.toLong()
      val bitmap = picture?.let(::loadPicture)
      show(endsAt, title, channelName) { views(it, endsAt, title, bitmap) }
    }

    Function("hide") {
      NotificationManagerCompat.from(context).cancel(TAG, ID)
    }
  }

  /** `custom` makes the layouts with picture and large time; null keeps Android's standard look. */
  private fun show(endsAtMs: Long, title: String, channelName: String, custom: ((Int) -> RemoteViews)?) {
    val manager = NotificationManagerCompat.from(context)
    val leftMs = endsAtMs - System.currentTimeMillis()
    if (leftMs <= 0) {
      manager.cancel(TAG, ID)
      return
    }
    manager.deleteNotificationChannel(OLD_CHANNEL)
    // Default importance shows it on the lock screen. The alert at the end has its own channel with sound;
    // this one never makes a sound, vibrates or pops up. Do not add setSilent: it puts the notification in a
    // group, and in tests on Android 16 the alert at the end was then muted.
    manager.createNotificationChannel(
      NotificationChannelCompat.Builder(CHANNEL, NotificationManagerCompat.IMPORTANCE_DEFAULT)
        .setName(channelName)
        .setSound(null, null)
        .setVibrationEnabled(false)
        .setShowBadge(false)
        .build()
    )
    val builder = NotificationCompat.Builder(context, CHANNEL)
      .setSmallIcon(smallIcon())
      .setContentTitle(title)
      .setWhen(endsAtMs)
      .setShowWhen(true)
      .setUsesChronometer(true)
      .setChronometerCountDown(true)
      .setTimeoutAfter(leftMs)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setContentIntent(openApp())
    if (custom != null) {
      builder
        .setShowWhen(false)
        .setUsesChronometer(false)
        .setStyle(NotificationCompat.DecoratedCustomViewStyle())
        .setCustomContentView(custom(R.layout.rest_countdown))
        .setCustomBigContentView(custom(R.layout.rest_countdown_big))
    }
    try {
      manager.notify(TAG, ID, builder.build())
    } catch (_: SecurityException) {
      // Notifications are not allowed: the countdown in the app is what matters.
    }
  }

  private fun views(layout: Int, endsAtMs: Long, title: String, picture: Bitmap?) =
    RemoteViews(context.packageName, layout).apply {
      setTextViewText(R.id.rest_title, title)
      // The chronometer counts on the clock since the phone started, not on the time of day.
      val base = SystemClock.elapsedRealtime() + (endsAtMs - System.currentTimeMillis())
      setChronometerCountDown(R.id.rest_time, true)
      setChronometer(R.id.rest_time, base, null, true)
      if (picture != null) {
        setImageViewBitmap(R.id.rest_picture, picture)
        setViewVisibility(R.id.rest_picture, View.VISIBLE)
      }
    }

  /** A picture from the app itself: a file, or the name of a resource in the APK. Null when it cannot be read. */
  private fun loadPicture(source: String): Bitmap? =
    try {
      val uri = Uri.parse(source)
      val resource = when {
        uri.scheme == null -> source
        source.startsWith("file:///android_res/") -> uri.lastPathSegment?.substringBeforeLast('.')
        else -> null
      }
      val path = if (resource == null && uri.scheme == "file") uri.path else null
      val decode = { options: BitmapFactory.Options ->
        when {
          resource != null -> {
            val id = context.resources.getIdentifier(resource, "drawable", context.packageName)
            if (id == 0) null else BitmapFactory.decodeResource(context.resources, id, options)
          }
          path != null -> BitmapFactory.decodeFile(path, options)
          else -> null
        }
      }
      val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      decode(size)
      val longest = maxOf(size.outWidth, size.outHeight)
      if (longest <= 0) {
        null
      } else {
        // inScaled would blow a resource up to the density of the screen.
        val options = BitmapFactory.Options().apply {
          inScaled = false
          inSampleSize = Integer.highestOneBit(maxOf(1, longest / PICTURE_PX))
        }
        decode(options)?.let(::shrink)
      }
    } catch (_: Exception) {
      null
    }

  private fun shrink(bitmap: Bitmap): Bitmap {
    val longest = maxOf(bitmap.width, bitmap.height)
    if (longest <= PICTURE_PX) return bitmap
    val scale = PICTURE_PX.toFloat() / longest
    return Bitmap.createScaledBitmap(
      bitmap,
      maxOf(1, (bitmap.width * scale).toInt()),
      maxOf(1, (bitmap.height * scale).toInt()),
      true
    )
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
