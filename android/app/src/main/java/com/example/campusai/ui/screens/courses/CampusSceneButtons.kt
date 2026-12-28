package com.example.campusai.ui.screens.courses

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import com.example.campusai.ui.components.GlassButton as Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import com.example.campusai.R

internal val CampusNight = Color(0xFF182638)
internal val CampusChalk = Color(0xFFF2E9D3)
internal val CampusAmber = Color(0xFFDAB27A)
internal val CampusActionShape = RoundedCornerShape(12.dp)

@Composable
internal fun CampusSceneBackButton(onBack: () -> Unit, label: String) {
    Box(
        Modifier.size(48.dp)
            .clip(CircleShape)
            .background(Color(0xEC1A3440))
            .border(1.dp, CampusChalk.copy(alpha = .35f), CircleShape)
            .clickable(role = Role.Button, onClick = onBack),
        contentAlignment = Alignment.Center,
    ) {
        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = label, tint = CampusChalk)
    }
}

@Composable
internal fun CampusScenePrimaryButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    content: @Composable RowScope.() -> Unit,
) {
    Button(
        onClick = onClick,
        modifier = modifier.heightIn(min = 48.dp),
        enabled = enabled,
        shape = CampusActionShape,
        colors = ButtonDefaults.buttonColors(
            containerColor = CampusAmber,
            contentColor = CampusNight,
            disabledContainerColor = Color(0xFF52615F),
            disabledContentColor = CampusChalk,
        ),
        content = content,
    )
}

@Composable
internal fun CampusStageBackdrop(modifier: Modifier = Modifier) {
    Box(modifier.background(CampusNight)) {
        Image(painterResource(R.drawable.focus_hall_wallpaper_coastal_twilight), null,
            Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
        Box(Modifier.matchParentSize().background(Brush.verticalGradient(listOf(
            Color(0x4D101D2B), Color(0x66101D2B), Color(0xB5182638)))))
    }
}
