export function profileOwnerDto(profile) {
    return {
        id: profile._id.toString(),
        fullName: profile.fullName,
        headline: profile.headline ?? null,
        bio: profile.bio ?? null,
        location: profile.location ?? null,
        avatarAsset: profile.avatarAsset?.toString() ?? null,
        socialLinks: profile.socialLinks.map(({ label, url }) => ({ label, url })),
        contactEmail: profile.contactEmail ?? null,
        publicFields: { email: profile.publicFields.email, location: profile.publicFields.location },
        defaultLocale: profile.defaultLocale,
        publishState: profile.publishState,
        createdAt: profile.createdAt.toISOString(),
        updatedAt: profile.updatedAt.toISOString(),
    };
}
export function projectOwnerDto(project) {
    return {
        id: project._id.toString(),
        title: project.title,
        slug: project.slug,
        summary: project.summary ?? null,
        description: project.description ?? null,
        techStack: [...project.techStack],
        coverAsset: project.coverAsset?.toString() ?? null,
        screenshots: project.screenshots.map((assetId) => assetId.toString()),
        liveUrl: project.liveUrl ?? null,
        repoUrl: project.repoUrl ?? null,
        status: project.status,
        featured: project.featured,
        sortOrder: project.sortOrder,
        publishState: project.publishState,
        createdAt: project.createdAt.toISOString(),
        updatedAt: project.updatedAt.toISOString(),
    };
}
export function skillOwnerDto(skill) {
    return {
        id: skill._id.toString(),
        name: skill.name,
        category: skill.category ?? null,
        status: skill.status,
        progressSelfReported: skill.progressSelfReported,
        evidenceProjectIds: skill.evidenceProjectIds.map((id) => id.toString()),
        publishState: skill.publishState,
        createdAt: skill.createdAt.toISOString(),
        updatedAt: skill.updatedAt.toISOString(),
    };
}
export function achievementOwnerDto(achievement) {
    return {
        id: achievement._id.toString(),
        title: achievement.title,
        type: achievement.type,
        issuer: achievement.issuer ?? null,
        credentialId: achievement.credentialId ?? null,
        issueDate: achievement.issueDate?.toISOString() ?? null,
        expiryDate: achievement.expiryDate?.toISOString() ?? null,
        verificationUrl: achievement.verificationUrl ?? null,
        verificationStatus: achievement.verificationStatus,
        evidenceAsset: achievement.evidenceAsset?.toString() ?? null,
        visibility: achievement.visibility,
        publishState: achievement.publishState,
        createdAt: achievement.createdAt.toISOString(),
        updatedAt: achievement.updatedAt.toISOString(),
    };
}
export function careerEntryOwnerDto(entry) {
    return {
        id: entry._id.toString(),
        kind: entry.kind,
        title: entry.title,
        organization: entry.organization ?? null,
        startDate: entry.startDate?.toISOString() ?? null,
        endDate: entry.endDate?.toISOString() ?? null,
        description: entry.description ?? null,
        publishState: entry.publishState,
        createdAt: entry.createdAt.toISOString(),
        updatedAt: entry.updatedAt.toISOString(),
    };
}
export function goalOwnerDto(goal) {
    return {
        id: goal._id.toString(),
        title: goal.title,
        horizon: goal.horizon,
        targetDate: goal.targetDate?.toISOString() ?? null,
        status: goal.status,
        description: goal.description ?? null,
        relatedTechnologies: [...goal.relatedTechnologies],
        publishState: goal.publishState,
        createdAt: goal.createdAt.toISOString(),
        updatedAt: goal.updatedAt.toISOString(),
    };
}
export function assetDto(asset) {
    return {
        id: asset._id.toString(),
        key: asset.key,
        url: asset.url,
        width: asset.width,
        height: asset.height,
    };
}
export function contactMessageOwnerDto(message) {
    return {
        id: message._id.toString(),
        name: message.name,
        email: message.email,
        subject: message.subject,
        message: message.message,
        status: message.status,
        createdAt: message.createdAt.toISOString(),
        updatedAt: message.updatedAt.toISOString(),
    };
}
export function publicProfileDto(profile, avatarUrl) {
    return {
        fullName: profile.fullName,
        headline: profile.headline ?? null,
        bio: profile.bio ?? null,
        ...(profile.publicFields.location ? { location: profile.location ?? null } : {}),
        ...(profile.publicFields.email && profile.contactEmail
            ? { contactEmail: profile.contactEmail }
            : {}),
        avatarUrl,
        socialLinks: profile.socialLinks.map(({ label, url }) => ({ label, url })),
        defaultLocale: profile.defaultLocale,
    };
}
export function publicProjectDto(project, assetUrls) {
    return {
        title: project.title,
        slug: project.slug,
        summary: project.summary ?? null,
        description: project.description ?? null,
        techStack: [...project.techStack],
        coverUrl: project.coverAsset ? assetUrls.get(project.coverAsset.toString()) ?? null : null,
        screenshotUrls: project.screenshots.map((assetId) => assetUrls.get(assetId.toString())).filter((url) => url !== undefined),
        liveUrl: project.liveUrl ?? null,
        repoUrl: project.repoUrl ?? null,
        status: project.status,
        featured: project.featured,
    };
}
export function publicSkillDto(skill) {
    return {
        name: skill.name,
        category: skill.category ?? null,
        status: skill.status,
        progressSelfReported: skill.progressSelfReported,
    };
}
export function publicAchievementDto(achievement, evidenceUrl) {
    return {
        title: achievement.title,
        type: achievement.type,
        issuer: achievement.issuer ?? null,
        credentialId: achievement.credentialId ?? null,
        issueDate: achievement.issueDate?.toISOString() ?? null,
        expiryDate: achievement.expiryDate?.toISOString() ?? null,
        verificationUrl: achievement.verificationUrl ?? null,
        verificationStatus: achievement.verificationStatus,
        evidenceUrl,
    };
}
export function publicCareerEntryDto(entry) {
    return {
        kind: entry.kind,
        title: entry.title,
        organization: entry.organization ?? null,
        startDate: entry.startDate?.toISOString() ?? null,
        endDate: entry.endDate?.toISOString() ?? null,
        description: entry.description ?? null,
    };
}
export function publicGoalDto(goal) {
    return {
        title: goal.title,
        horizon: goal.horizon,
        targetDate: goal.targetDate?.toISOString() ?? null,
        status: goal.status,
        description: goal.description ?? null,
        relatedTechnologies: [...goal.relatedTechnologies],
    };
}
export function projectMilestoneOwnerDto(milestone) {
    return {
        id: milestone._id.toString(),
        projectId: milestone.projectId.toString(),
        title: milestone.title,
        description: milestone.description ?? null,
        date: milestone.date.toISOString(),
        status: milestone.status,
        sortOrder: milestone.sortOrder,
        publishState: milestone.publishState,
        createdAt: milestone.createdAt.toISOString(),
        updatedAt: milestone.updatedAt.toISOString(),
    };
}
export function publicProjectMilestoneDto(milestone) {
    return {
        title: milestone.title,
        description: milestone.description ?? null,
        date: milestone.date.toISOString(),
        status: milestone.status,
    };
}
export function projectReleaseOwnerDto(release) {
    return {
        id: release._id.toString(),
        projectId: release.projectId.toString(),
        version: release.version,
        name: release.name ?? null,
        releaseDate: release.releaseDate.toISOString(),
        notes: release.notes ?? null,
        changes: release.changes.map((change) => ({
            type: change.type,
            description: change.description,
        })),
        sortOrder: release.sortOrder,
        publishState: release.publishState,
        createdAt: release.createdAt.toISOString(),
        updatedAt: release.updatedAt.toISOString(),
    };
}
export function publicProjectReleaseDto(release) {
    return {
        version: release.version,
        name: release.name ?? null,
        releaseDate: release.releaseDate.toISOString(),
        notes: release.notes ?? null,
        changes: release.changes.map((change) => ({
            type: change.type,
            description: change.description,
        })),
    };
}
export function badgeDefinitionOwnerDto(definition) {
    return {
        id: definition._id.toString(),
        title: definition.title,
        slug: definition.slug,
        criteria: definition.criteria,
        description: definition.description ?? null,
        archived: definition.archived,
        createdAt: definition.createdAt.toISOString(),
        updatedAt: definition.updatedAt.toISOString(),
    };
}
export function badgeAwardOwnerDto(award) {
    return {
        id: award._id.toString(),
        definitionId: award.definitionId.toString(),
        publicId: award.publicId,
        title: award.title,
        criteria: award.criteria,
        earnedAt: award.earnedAt.toISOString(),
        evidenceUrl: award.evidenceUrl ?? null,
        verificationStatus: award.verificationStatus,
        revokedAt: award.revokedAt?.toISOString() ?? null,
        revoked: Boolean(award.revokedAt),
        createdAt: award.createdAt.toISOString(),
        updatedAt: award.updatedAt.toISOString(),
    };
}
export function publicBadgeDto(award) {
    return {
        publicId: award.publicId,
        title: award.title,
        criteria: award.criteria,
        earnedAt: award.earnedAt.toISOString(),
        evidenceUrl: award.evidenceUrl ?? null,
        verificationStatus: award.verificationStatus,
    };
}
